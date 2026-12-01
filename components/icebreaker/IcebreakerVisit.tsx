'use client';

import { nanoid } from 'nanoid';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { IcebreakerEntry } from '@/lib/icebreaker/entry';
import type { IcebreakerCourse, IcebreakerEvent, IcebreakerState } from '@/lib/icebreaker/types';
import { IcebreakerStage } from './IcebreakerStage';

function postRecord(body: IcebreakerEvent) {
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
  const [finished, setFinished] = useState(false);
  const [interest, setInterest] = useState(state?.interestDomain ?? null);
  const [failed, setFailed] = useState(false);
  const session = useRef<{ id: string; start: number } | null>(null);
  const queue = useRef<IcebreakerEvent[]>([]);
  const sending = useRef(false);
  const submitted = useRef(false);

  const flush = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    try {
      while (queue.current.length) {
        const body = queue.current[0];
        const response = await postRecord(body);
        if (!response.ok) throw new Error('Save failed');
        queue.current.shift();
      }
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      sending.current = false;
    }
  }, []);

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
    record('enter', null);
  }, [record]);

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

  function finish(type: 'skip' | 'complete', domain: string | null) {
    if (submitted.current) return;
    submitted.current = true;
    record(type, domain);
    setFinished(true);
  }

  const content =
    state && !finished ? (
      <IcebreakerStage
        course={course?.hook ? { name: course.name, hook: course.hook } : undefined}
        onSelect={(domain) => {
          setInterest(domain);
          record('select', domain);
        }}
        onReveal={(domain) => record('reveal', domain)}
        onSkip={(domain) => finish('skip', domain)}
        onContinue={() => finish('complete', course?.hook?.domain ?? interest)}
      />
    ) : null;
  return (
    <>
      {content ?? children}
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
    </>
  );
}
