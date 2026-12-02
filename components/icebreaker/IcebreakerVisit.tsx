'use client';

import { nanoid } from 'nanoid';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { FirstVisitHomeContext } from '@/lib/icebreaker/home-context';
import type { IcebreakerEntry } from '@/lib/icebreaker/entry';
import type {
  IcebreakerCourse,
  IcebreakerEvent,
  IcebreakerProfile,
  IcebreakerState,
} from '@/lib/icebreaker/types';
import { IcebreakerStage } from './IcebreakerStage';
import { LearnerProfile } from './LearnerProfile';
import { CourseRecommendationView } from './CourseRecommendationView';

function postRecord(body: IcebreakerEvent | IcebreakerProfile) {
  return fetch('/api/icebreaker', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    keepalive: true,
  });
}

export function IcebreakerVisit({
  entry,
  state,
  course,
  children,
}: {
  entry: IcebreakerEntry;
  state: IcebreakerState | null;
  course: IcebreakerCourse | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const [profile, setProfile] = useState(!!(state?.completed || (course && !course.hook)));
  const [interest, setInterest] = useState(state?.interestDomain ?? null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const session = useRef<{ id: string; start: number } | null>(null);
  const queue = useRef<(IcebreakerEvent | IcebreakerProfile)[]>([]);
  const sending = useRef(false);
  const finished = useRef(false);
  const courseReturnPath = useRef<string | null>(null);

  const flush = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    try {
      while (queue.current.length) {
        const body = queue.current[0];
        const response = await postRecord(body);
        if (!response.ok) throw new Error('Save failed');
        queue.current.shift();
        if (body.type === 'profile') {
          const target = courseReturnPath.current;
          if (target && target !== location.pathname + location.search + location.hash)
            router.replace(target);
          else router.refresh();
        }
      }
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      sending.current = false;
    }
  }, [router]);

  const record = useCallback(
    (type: IcebreakerEvent['type'], domain: string | null) => {
      if (!session.current) {
        session.current = { id: nanoid(), start: performance.now() };
        queue.current.push({
          ...entry,
          type: 'enter',
          sessionId: session.current.id,
          elapsedMs: 0,
        });
      }
      if (type !== 'enter') {
        queue.current.push({
          ...entry,
          type,
          domain,
          sessionId: session.current.id,
          elapsedMs: Math.round(performance.now() - session.current.start),
        });
      }
      void flush();
    },
    [entry, flush],
  );

  useEffect(() => {
    if (entry.courseId && !courseReturnPath.current) {
      courseReturnPath.current = location.pathname + location.search + location.hash;
    }
    record('enter', null);
  }, [record, entry.courseId]);

  useEffect(() => {
    // A reload can occur while the first write is still in flight. Send the
    // rest before this document goes away; the server deduplicates retries.
    function sendPending() {
      const remaining = sending.current ? queue.current.slice(1) : queue.current;
      for (const body of remaining) void postRecord(body).catch(() => {});
    }
    window.addEventListener('pagehide', sendPending);
    return () => window.removeEventListener('pagehide', sendPending);
  }, []);

  function toProfile(type: 'skip' | 'complete', domain: string | null) {
    if (finished.current) return;
    finished.current = true;
    record(type, domain);
    setProfile(true);
  }

  async function returnHome() {
    const response = await fetch('/api/icebreaker/recommendations', { method: 'DELETE' });
    if (!response.ok) throw new Error('Could not dismiss the course recommendations');
    router.refresh();
  }

  const firstVisit =
    state?.profiled && state.recommendationsPending
      ? { immersive: false, content: <CourseRecommendationView onReturnHome={returnHome} /> }
      : state
        ? {
            immersive: !profile,
            content: (
              <IcebreakerStage
                course={course?.hook ? { name: course.name, hook: course.hook } : undefined}
                showProfile={profile}
                onSelect={(domain) => {
                  setInterest(domain);
                  record('select', domain);
                }}
                onReveal={(domain) => record('reveal', domain)}
                onSkip={(domain) => toProfile('skip', domain)}
                onContinue={() => toProfile('complete', course?.hook?.domain ?? interest)}
                profile={
                  <LearnerProfile
                    initialInterest={interest}
                    saving={saving}
                    onSave={(answers) => {
                      setSaving(true);
                      queue.current.push(
                        entry.entryType === 'home'
                          ? {
                              ...answers,
                              requestRecommendations: true,
                              recommendationSessionId: finished.current
                                ? session.current?.id
                                : undefined,
                            }
                          : answers,
                      );
                      void flush();
                    }}
                  />
                }
              />
            ),
          }
        : null;
  return (
    <FirstVisitHomeContext.Provider value={firstVisit}>
      {children}
      {failed && (
        <div
          role="alert"
          className="fixed bottom-3 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl bg-zinc-900 px-4 py-2 text-sm text-white shadow-lg"
        >
          学习记录暂未保存。
          <button type="button" className="underline" onClick={() => void flush()}>
            重试
          </button>
        </div>
      )}
    </FirstVisitHomeContext.Provider>
  );
}
