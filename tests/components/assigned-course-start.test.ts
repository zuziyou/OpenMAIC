// @vitest-environment jsdom
import { StrictMode, act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { AssignedCourseStart } from '@/components/icebreaker/AssignedCourseStart';
import { startRecommendedCourse } from '@/lib/icebreaker/recommendation-client';

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/lib/icebreaker/recommendation-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/icebreaker/recommendation-client')>()),
  startRecommendedCourse: vi.fn(),
}));
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it('waits for enrollment before opening the first step, and retries a failed start', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const start = vi.mocked(startRecommendedCourse);
  start.mockRejectedValueOnce(new Error('temporarily unavailable')).mockResolvedValueOnce({
    courseId: 'finance',
    firstSceneId: 'step-1',
    newlyEnrolled: true,
  });
  const view = document.createElement('div');
  const root = createRoot(view);
  try {
    await act(async () =>
      root.render(
        createElement(StrictMode, {}, createElement(AssignedCourseStart, { courseId: 'finance' })),
      ),
    );
    expect(start).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledWith('finance', 'course-link');
    expect(view.textContent).toContain('重试');
    expect(router.replace).not.toHaveBeenCalled();
    await act(async () => view.querySelector('button')!.click());
    expect(router.replace).toHaveBeenCalledWith('/classroom/finance?scene=step-1');
    expect(start).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => root.unmount());
  }
});
