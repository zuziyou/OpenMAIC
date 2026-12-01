// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LearnerProfile } from '@/components/icebreaker/LearnerProfile';

let root: Root;
let container: HTMLDivElement;
const save = vi.fn();

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  save.mockReset();
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  await act(async () =>
    root.render(
      createElement(LearnerProfile, {
        initialInterest: '商业金融',
        saving: false,
        onSave: save,
      }),
    ),
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function button(label: string) {
  return Array.from(container.querySelectorAll('button')).find(
    (item) => item.textContent === label,
  )!;
}

async function click(label: string) {
  await act(async () => button(label).click());
}

async function type(label: string, value: string) {
  const input = container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

it('submits a custom goal, updated interest and name and tracks the active question', async () => {
  expect(button('下一句').disabled).toBe(true);
  expect(container.querySelector('[aria-current="step"]')?.textContent).toContain('学习目标');
  await click('自己写');
  await type('自己的学习目标', '  学会看报表  ');
  await click('下一句');
  expect(container.querySelector('[aria-current="step"]')?.textContent).toContain('兴趣方向');
  expect(button('商业金融').getAttribute('aria-pressed')).toBe('true');
  await click('日常逻辑');
  await click('下一句');
  expect(container.querySelector('[aria-current="step"]')?.textContent).toContain('称呼');
  expect(button('完成建档').disabled).toBe(true);
  await type('称呼', '  小林  ');
  await click('完成建档');
  expect(save).toHaveBeenCalledExactlyOnceWith({
    type: 'profile',
    goal: '学会看报表',
    interestDomain: '日常逻辑',
    nickname: '小林',
  });
});

it('allows all three questions to be skipped, reverting an unconfirmed interest edit', async () => {
  await click('自己写');
  await type('自己的学习目标', '   ');
  expect(button('下一句').disabled).toBe(true);
  await click('跳过这句');
  await click('AI 科技');
  await click('跳过这句');
  await click('跳过这句');
  expect(save).toHaveBeenCalledExactlyOnceWith({
    type: 'profile',
    goal: undefined,
    interestDomain: '商业金融',
    nickname: null,
  });
});

it('clears the preselected interest only when the learner confirms the cleared response', async () => {
  await click('工作要用');
  await click('下一句');
  await click('清空选择');
  expect(container.querySelector('button[aria-pressed="true"]')).toBeNull();
  await click('下一句');
  await click('跳过这句');
  expect(save).toHaveBeenCalledExactlyOnceWith({
    type: 'profile',
    goal: '工作要用',
    interestDomain: null,
    nickname: null,
  });
});
