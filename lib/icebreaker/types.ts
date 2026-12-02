import { z } from 'zod';

const text = (limit: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(limit)
    .refine((value) => !value.includes('\0') && value.isWellFormed());

export const icebreakerHookSchema = z
  .object({
    id: text(128),
    domain: text(80),
    question: text(1000),
    context: text(500).optional(),
    options: z.array(text(300)).min(2).max(6),
    answerIndex: z.number().int().nonnegative(),
    explanation: text(1500),
    result: text(100).optional(),
    detail: text(300).optional(),
  })
  .refine((hook) => hook.answerIndex < hook.options.length, { path: ['answerIndex'] });

export type IcebreakerHook = z.infer<typeof icebreakerHookSchema>;
export interface IcebreakerCourse {
  name: string;
  hook: IcebreakerHook | null;
}

const entryType = z.enum(['home', 'course', 'reminder', 'weekly']);
export type IcebreakerEntryType = z.infer<typeof entryType>;

export const icebreakerEventSchema = z
  .object({
    type: z.enum(['enter', 'select', 'reveal', 'skip', 'complete']),
    sessionId: text(128),
    entryType,
    teacherAssigned: z.boolean(),
    courseId: text(256).nullish(),
    domain: text(80).nullish(),
    elapsedMs: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  })
  .refine((event) => event.type !== 'select' || Boolean(event.domain), { path: ['domain'] });

export type IcebreakerEvent = z.infer<typeof icebreakerEventSchema>;
export const icebreakerProfileSchema = z.object({
  type: z.literal('profile'),
  requestRecommendations: z.boolean().optional(),
  recommendationSessionId: text(128).optional(),
  goal: text(300).nullish(),
  interestDomain: text(80).nullish(),
  nickname: text(80).nullish(),
});
export type IcebreakerProfile = z.infer<typeof icebreakerProfileSchema>;
export const learnerGoalPatchSchema = icebreakerProfileSchema
  .pick({ goal: true })
  .required()
  .strict();

export interface IcebreakerState {
  recommendationsPending?: boolean;
  completed: boolean;
  profiled: boolean;
  goal: string | null;
  interestDomain: string | null;
  nickname: string | null;
}
