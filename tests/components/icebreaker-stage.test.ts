// @vitest-environment jsdom
import { act, createElement, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { IcebreakerStage } from '@/components/icebreaker/IcebreakerStage';
import { games } from '@/components/icebreaker/games';

let root: Root;
let container: HTMLDivElement;
let props: ComponentProps<typeof IcebreakerStage>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  props = {
    showProfile: false,
    profile: createElement('p', null, '来这儿主要为什么？'),
    onSelect: vi.fn(),
    onReveal: vi.fn(),
    onSkip: vi.fn(),
    onContinue: vi.fn(),
  };
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function render(overrides: Partial<typeof props> = {}) {
  props = { ...props, ...overrides };
  await act(async () => root.render(createElement(IcebreakerStage, props)));
}

async function click(text: string) {
  const button = Array.from(container.querySelectorAll('button')).find((item) =>
    item.textContent.includes(text),
  );
  expect(button, text).toBeDefined();
  await act(async () => button!.click());
}

it('shows finance first, records a choice immediately, and skips from the question', async () => {
  await render();
  const cards = Array.from(container.querySelectorAll('[role="main"] button'));
  expect(cards).toHaveLength(4);
  expect(cards[0].textContent).toContain('商业金融');
  expect(cards.every((card) => card.textContent.includes('约 30 秒'))).toBe(true);
  await click('AI 科技');
  expect(props.onSelect).toHaveBeenCalledExactlyOnceWith('AI 科技');
  await click('先不玩了');
  expect(props.onSkip).toHaveBeenCalledExactlyOnceWith('AI 科技');
  expect(props.onReveal).not.toHaveBeenCalled();
});

it.each([true, false])(
  'reveals the actual course hook with the matching reaction (correct=%s)',
  async (right) => {
    const hook = {
      id: 'course-first',
      domain: '物理',
      question: '光和声音谁先到？',
      context: '闪电和雷声同时出发。',
      options: ['光', '声音'],
      answerIndex: 0,
      result: '光先到',
      detail: '先看到闪电，再听见雷声',
      explanation: '相同距离下，光先到达。',
    };
    await render({ course: { name: '声音实验', hook } });
    expect(container.textContent).toContain('来自《声音实验》课程链接');
    expect(container.textContent).toContain(hook.context);
    const options = Array.from(container.querySelectorAll('[role="main"] button')).map(
      (item) => item.textContent,
    );
    expect(options).toEqual(hook.options);
    const index = right ? 0 : 1;
    await click(hook.options[index]);
    expect(props.onSelect).not.toHaveBeenCalled();
    expect(props.onReveal).toHaveBeenCalledExactlyOnceWith(hook.domain, index);
    expect(container.querySelector('article')?.textContent).toContain(hook.explanation);
    expect(container.querySelector('article h1')?.textContent).toBe(hook.result);
    expect(container.querySelector('article')?.textContent).toContain(hook.detail);
    expect(container.querySelector('footer')?.textContent).toContain(right ? '猜中了' : '意外');
    await act(async () => {
      vi.advanceTimersByTime(2399);
    });
    expect(props.onContinue).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(props.onContinue).toHaveBeenCalledTimes(1);
  },
);

it.each(['继续', '先不玩了'])(
  'cancels auto-continue after tapping %s on the reveal',
  async (action) => {
    await render();
    await click(games[0].domain);
    await click(games[0].options[1]);
    const card = container.querySelector('article');
    expect(card).toBeTruthy();
    await click(action);
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(props.onContinue).toHaveBeenCalledTimes(action === '继续' ? 1 : 0);
    expect(props.onSkip).toHaveBeenCalledTimes(action === '先不玩了' ? 1 : 0);
    await render({ showProfile: true });
    expect(container.querySelector('article')).toBe(card);
    expect(card?.querySelector('h1')?.textContent).toBe(games[0].result);
    expect(container.querySelector('[data-stage-content]')?.firstElementChild).toBe(card);
    expect(container.textContent).toContain('来这儿主要为什么？');
  },
);

it('skips directly from the four cards without recording a domain or fabricating a result', async () => {
  await render();
  await click('先不玩了');
  expect(props.onSkip).toHaveBeenCalledExactlyOnceWith(null);
  expect(props.onSelect).not.toHaveBeenCalled();
  await render({ showProfile: true });
  expect(container.querySelector('article')).toBeNull();
});
