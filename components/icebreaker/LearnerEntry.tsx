import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { isServerPersistenceConfigured } from '@/lib/config/feature-flags';
import { icebreakerEntry, type EntryQuery } from '@/lib/icebreaker/entry';
import { readPageOwner } from '@/lib/server/identity/resolve';
import {
  getIcebreakerCourse,
  getIcebreakerState,
  isIcebreakerLearner,
} from '@/lib/server/icebreaker';
import { IcebreakerVisit } from './IcebreakerVisit';
import { isWorkbenchEntryEnabled } from '@/lib/workbench/entry-gate';
import { WorkspaceEntry } from '@/components/workbench/WorkspaceEntry';
import { ClassicHomePage } from '@/app/classic-home';

export async function LearnerEntry({
  searchParams,
  classroomId,
  children,
}: {
  searchParams: Promise<EntryQuery>;
  classroomId?: string;
  children: ReactNode;
}) {
  if (!isServerPersistenceConfigured()) return children;
  const query = await searchParams;
  if (!classroomId && query.session && !query.entry) return children;
  const courseId = classroomId ?? (typeof query.course === 'string' ? query.course : undefined);
  const owner = await readPageOwner(new Headers(await headers()));
  if (!owner || !isIcebreakerLearner(owner)) return children;

  const entry = icebreakerEntry(query, courseId);
  const deepLink = entry.entryType === 'reminder' || entry.entryType === 'weekly';
  const state = deepLink ? null : await getIcebreakerState(owner.ownerId);
  const course =
    courseId && state && !state.profiled ? await getIcebreakerCourse(owner, courseId) : null;
  const showOnboarding = !!state && !state.profiled && (!courseId || !!course);
  let surface = children;
  if (showOnboarding && classroomId) {
    surface = isWorkbenchEntryEnabled() ? <WorkspaceEntry /> : <ClassicHomePage />;
  }

  return (
    <IcebreakerVisit
      key={JSON.stringify([owner.ownerId, entry])}
      entry={entry}
      state={showOnboarding ? state : null}
      course={course}
    >
      {surface}
    </IcebreakerVisit>
  );
}
