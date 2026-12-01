import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { isServerPersistenceConfigured } from '@/lib/config/feature-flags';
import { icebreakerEntry, type EntryQuery } from '@/lib/icebreaker/entry';
import { resolveRequestOwner } from '@/lib/server/identity/resolve';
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
  const auth = await resolveRequestOwner({ headers: new Headers(await headers()) });
  if (!auth.ok || !isIcebreakerLearner(auth.principal)) return children;

  const entry = icebreakerEntry(query, courseId);
  const deepLink = entry.entryType === 'reminder' || entry.entryType === 'weekly';
  const state = deepLink ? null : await getIcebreakerState(auth.principal.ownerId);
  const course =
    courseId && state && !state.completed
      ? await getIcebreakerCourse(auth.principal, courseId)
      : null;
  const showOnboarding = !!state && !state.completed && (!courseId || !!course?.hook);
  let workspaceSurface: ReactNode;
  if (showOnboarding && classroomId) {
    workspaceSurface = isWorkbenchEntryEnabled() ? <WorkspaceEntry /> : <ClassicHomePage />;
  }

  return (
    <IcebreakerVisit
      key={JSON.stringify([auth.principal.ownerId, entry])}
      entry={entry}
      state={showOnboarding ? state : null}
      course={course}
      workspaceSurface={workspaceSurface}
    >
      {children}
    </IcebreakerVisit>
  );
}
