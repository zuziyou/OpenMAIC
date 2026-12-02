'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  recommendedCourseDestination,
  startRecommendedCourse,
} from '@/lib/icebreaker/recommendation-client';
import { Button } from '@/components/ui/button';

/** Enroll on a real visit. Server rendering and Next's link prefetch must stay read-only. */
export function AssignedCourseStart({ courseId }: { courseId: string }) {
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const pending = useRef<ReturnType<typeof startRecommendedCourse> | null>(null);
  useEffect(() => {
    let active = true;
    pending.current ??= startRecommendedCourse(courseId, 'course-link');
    pending.current
      .then((result) => {
        if (!active) return;
        if (result.newlyEnrolled) router.replace(recommendedCourseDestination(result));
        else router.refresh();
      })
      .catch(() => {
        if (active) {
          pending.current = null;
          setFailed(true);
        }
      });
    return () => {
      active = false;
    };
  }, [courseId, router, attempt]);

  return (
    <main className="grid min-h-dvh place-items-center bg-background p-6 text-foreground">
      <section className="space-y-4 text-center">
        <p role="status">{failed ? '这门课程暂时无法开始。' : '正在进入老师分享的课程…'}</p>
        {failed && (
          <div className="flex justify-center gap-3">
            <Button
              onClick={() => {
                setFailed(false);
                setAttempt((value) => value + 1);
              }}
            >
              重试
            </Button>
            <Button asChild variant="outline">
              <Link href="/">返回首页</Link>
            </Button>
          </div>
        )}
      </section>
    </main>
  );
}
