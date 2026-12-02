// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CourseRecommendationView } from '@/components/icebreaker/CourseRecommendationView';

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const fetcher = vi.fn<typeof fetch>();
const goHome = vi.fn<() => Promise<void>>();
const course = {
  id: 'course-a',
  name: '公司金融',
  description: '从债券价格认识利率。',
  domain: '商业金融',
  firstSceneId: 'step/1',
  sceneCount: 4,
  enrolled: false,
  reason: '刚才那局国债价格的答案就在这门课里。',
};
const other = {
  ...course,
  id: 'course-b',
  name: '日常推理',
  domain: '日常逻辑',
  reason: '你提到想解决工作问题，这门课可以练习判断。',
};
let root: Root;
let container: HTMLDivElement;
const endpoint = '/api/icebreaker/recommendations';
function json(data: unknown) {
  return Response.json(data);
}
function button(label: string, from: HTMLElement = container) {
  const match = Array.from(from.querySelectorAll('button')).find(
    (el) => el.textContent.trim() === label,
  );
  expect(match, label).toBeDefined();
  return match!;
}
async function click(label: string, from?: HTMLElement) {
  await act(async () => button(label, from).click());
}
async function mount() {
  await act(async () =>
    root.render(createElement(CourseRecommendationView, { onReturnHome: goHome })),
  );
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', fetcher.mockReset());
  router.push.mockReset();
  goHome.mockReset().mockResolvedValue(undefined);
  root = createRoot((container = document.body.appendChild(document.createElement('div'))));
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it('shows the matched reason, retries a failed start on the same card, and opens the first step', async () => {
  fetcher
    .mockResolvedValueOnce(json({ mode: 'matched', courses: [course] }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(
      json({ courseId: course.id, firstSceneId: course.firstSceneId, newlyEnrolled: true }),
    );
  await mount();
  expect(container.querySelectorAll('article')).toHaveLength(1);
  expect(container.textContent).toContain(course.reason);
  expect(fetcher.mock.calls).toHaveLength(1);
  await click('开始');
  expect(container.querySelector('article [role="alert"]')).toBeTruthy();
  expect(router.push).not.toHaveBeenCalled();
  await click('重试开始');
  for (const [url, init] of fetcher.mock.calls.slice(1)) {
    expect(url).toBe(endpoint);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      courseId: course.id,
      source: 'recommendation',
    });
  }
  expect(router.push).toHaveBeenCalledExactlyOnceWith('/classroom/course-a?scene=step%2F1');
});

it('shows both goal-based reasons and browses the catalog without enrolling', async () => {
  fetcher
    .mockResolvedValueOnce(json({ mode: 'goals', courses: [course, other] }))
    .mockResolvedValueOnce(json({ courses: [{ ...other, enrolled: true }] }))
    .mockResolvedValueOnce(
      json({ courseId: other.id, firstSceneId: other.firstSceneId, newlyEnrolled: false }),
    );
  await mount();
  expect(container.textContent).toContain(course.reason);
  expect(container.textContent).toContain(other.reason);
  await click('看全部课程');
  expect(container.querySelector('section')?.getAttribute('aria-label')).toBe('全部课程');
  expect(button('查看课程').getAttribute('aria-expanded')).toBe('false');
  expect(container.textContent).not.toContain(other.description);
  await click('查看课程');
  expect(button('收起详情').getAttribute('aria-expanded')).toBe('true');
  expect(fetcher.mock.calls.map(([url, init]) => [url, init?.method ?? 'GET'])).toEqual([
    [endpoint, 'GET'],
    [endpoint + '?catalog=1', 'GET'],
  ]);
  expect(container.textContent).toContain(other.description);
  expect(container.textContent).not.toContain(other.reason);
  await click('继续学习');
  expect(JSON.parse(String(fetcher.mock.calls[2][1]?.body))).toEqual({
    courseId: other.id,
    source: 'catalog',
  });
  expect(router.push).toHaveBeenCalledExactlyOnceWith('/classroom/course-b');
});

it('lets the learner retry a load or leave, including when dismissing the recommendation fails', async () => {
  fetcher
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(json({ mode: 'empty', courses: [] }));
  goHome.mockRejectedValueOnce(new Error('offline'));
  await mount();
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('没有加载成功');
  await click('重新加载');
  expect(container.querySelector('[role="status"]')?.textContent).toContain('暂时没有可推荐的课程');
  await click('返回首页');
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('返回首页失败');
  await click('重试返回首页');
  expect(goHome).toHaveBeenCalledTimes(2);
  expect(button('正在返回…').disabled).toBe(true);
  expect(router.push).not.toHaveBeenCalled();
});
