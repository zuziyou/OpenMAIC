// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { IcebreakerVisit } from '@/components/icebreaker/IcebreakerVisit';
import { icebreakerEntry } from '@/lib/icebreaker/entry';
import { useFirstVisitHome } from '@/lib/icebreaker/home-context';

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const post = vi.fn<typeof fetch>();
let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  router.refresh.mockReset();
  post.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', post);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function enter() {
  function Home() {
    return useFirstVisitHome()?.content ?? null;
  }
  const visit = {
    entry: icebreakerEntry({}),
    state: { completed: false, profiled: false, interestDomain: null, goal: null, nickname: null },
    course: null,
    children: createElement(Home),
  };
  await act(async () => root.render(createElement(IcebreakerVisit, visit)));
}

async function click(text: string) {
  const button = Array.from(container.querySelectorAll('button')).find((item) =>
    item.textContent.includes(text),
  );
  expect(button, text).toBeDefined();
  await act(async () => button!.click());
}

function records() {
  return post.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
}

it('sends queued selection and skip with keepalive on pagehide while enter is still pending', async () => {
  post.mockReturnValueOnce(new Promise(() => {}));
  await enter();
  await click('AI 科技');
  await click('先不玩了');
  expect(records().map((event) => event.type)).toEqual(['enter']);

  window.dispatchEvent(new Event('pagehide'));
  const events = records();
  expect(events.map((event) => event.type)).toEqual(['enter', 'select', 'skip']);
  expect(events[0].sessionId).toEqual(expect.any(String));
  for (const event of events.slice(1)) {
    expect(event).toMatchObject({
      sessionId: events[0].sessionId,
      domain: 'AI 科技',
      entryType: 'home',
    });
  }
  for (const [url, init] of post.mock.calls) {
    expect(url).toBe('/api/icebreaker');
    expect(init).toMatchObject({ method: 'POST', keepalive: true });
  }
});

it('retries the same failed selection and refreshes after profile persistence', async () => {
  await enter();
  post.mockRejectedValueOnce(new TypeError('offline'));
  await click('商业金融');
  expect(container.querySelector('[role="alert"]')).toBeTruthy();
  const failedSelection = records()[1];
  expect(failedSelection).toMatchObject({ type: 'select', domain: '商业金融' });
  await click('重试');
  expect(records()[2]).toEqual(failedSelection);
  expect(container.querySelector('[role="alert"]')).toBeNull();

  await click('先不玩了');
  await click('跳过这句');
  await click('跳过这句');
  expect(router.refresh).not.toHaveBeenCalled();
  await click('跳过这句');
  expect(records().at(-1)).toMatchObject({
    type: 'profile',
    interestDomain: '商业金融',
    requestRecommendations: true,
    recommendationSessionId: failedSelection.sessionId,
  });
  expect(router.refresh).toHaveBeenCalledTimes(1);
});
