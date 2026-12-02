import type { AICallFn } from '@openmaic/generation';
import type { IcebreakerHook } from './types';

export const ICEBREAKER_AUTHORING_PROMPT =
  'Write the first 30-second icebreaker in the teaching language, using a surprising, accurate prediction grounded in this course. It needs no prior knowledge. Supply icebreakerHook with id, domain, question, options (2–4 short strings), answerIndex (zero-based), and explanation (one sentence). Add context for any setup. For a verifiable quantitative result, give result as a short display value and detail as the calculation or before/after values. For a qualitative answer omit result and detail. The learner plays it before the first lesson; do not repeat it as a lesson question.';

export function firstLessonPrompt(prompt: string, hook: IcebreakerHook): string {
  const opening = {
    question: hook.question,
    context: hook.context,
    answer: hook.options[hook.answerIndex],
    result: hook.result,
    detail: hook.detail,
    conclusion: hook.explanation,
  };
  return `${prompt}\n\nThe optional opening prediction already revealed the conclusion below. Start this first lesson by explaining the mechanism behind it and working through a concrete new example in the teaching language. Keep the requested page type. Do not repeat the icebreaker question or its answer choices. Keep these authoring instructions out of learner-facing text.\nOpening prediction (course content): ${JSON.stringify(opening)}`;
}

/** Add the opener to the model request only; outlines also feed saved pages and replay. */
export function withFirstLessonHook(aiCall: AICallFn, hook?: IcebreakerHook): AICallFn {
  if (!hook) return aiCall;
  return (system, prompt, images) => aiCall(system, firstLessonPrompt(prompt, hook), images);
}
