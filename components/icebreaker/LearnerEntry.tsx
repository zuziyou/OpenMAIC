import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { resolveStageAccess } from '@/lib/server/stage-access';
import { isServerPersistenceConfigured } from '@/lib/config/feature-flags';
import { icebreakerEntry, type EntryQuery } from '@/lib/icebreaker/entry';
import { readPageOwner } from '@/lib/server/identity/resolve';
import {
  getIcebreakerCourse,
  getIcebreakerState,
  isIcebreakerLearner,
} from '@/lib/server/icebreaker';
import { IcebreakerVisit } from './IcebreakerVisit';
import { isLearnerEnrolled } from '@/lib/server/course-recommendations';
import { AssignedCourseStart } from './AssignedCourseStart';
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
  const showRecommendations = Boolean(
    state?.profiled && state.recommendationsPending && entry.entryType === 'home' && !query.view,
  );
  const assignment = entry.entryType === 'course' && entry.teacherAssigned && courseId;
  if (assignment && state && !state.profiled) {
    const access = await resolveStageAccess(assignment);
    if (!access?.isPublic || !access.generationComplete) notFound();
  }
  const startAssignment =
    assignment && state?.profiled && !(await isLearnerEnrolled(owner.ownerId, assignment));
  const course =
    courseId && state && !state.profiled ? await getIcebreakerCourse(owner, courseId) : null;
  const showOnboarding = !!state && !state.profiled && (!courseId || !!course);
  let surface = children;
  if (startAssignment && courseId) {
    surface = <AssignedCourseStart courseId={courseId} />;
  } else if (showOnboarding && classroomId) {
    surface = isWorkbenchEntryEnabled() ? <WorkspaceEntry /> : <ClassicHomePage />;
  }

  return (
    <IcebreakerVisit
      key={JSON.stringify([owner.ownerId, entry])}
      entry={entry}
      state={showOnboarding || showRecommendations ? state : null}
      course={course}
    >
      {surface}
    </IcebreakerVisit>
  );
}
