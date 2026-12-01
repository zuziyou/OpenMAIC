import type { IcebreakerEntryType } from './types';

export type EntryQuery = Record<string, string | string[] | undefined>;

export function icebreakerEntry(query: EntryQuery, courseId?: string) {
  const entryType: IcebreakerEntryType =
    query.entry === 'weekly' || query.entry === 'reminder'
      ? query.entry
      : courseId
        ? 'course'
        : 'home';
  return { entryType, teacherAssigned: query.assigned === '1', courseId: courseId || null };
}

export type IcebreakerEntry = ReturnType<typeof icebreakerEntry>;
