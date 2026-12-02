import {
  icebreakerHookSchema,
  type IcebreakerCourse,
  type IcebreakerEvent,
  type IcebreakerProfile,
  type IcebreakerState,
} from '@/lib/icebreaker/types';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { getOwnerScopedDocumentStore } from '@/lib/server/agent-runtime/owner-scoped-documents';
import { OWNER_ROLES, type OwnerPrincipal } from '@/lib/server/identity/types';

export function isIcebreakerLearner(owner: OwnerPrincipal): boolean {
  return (
    owner.kind === 'user' &&
    !owner.roles.has(OWNER_ROLES.coursePublish) &&
    !owner.roles.has(OWNER_ROLES.admin)
  );
}

export async function getIcebreakerState(ownerId: string): Promise<IcebreakerState> {
  const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
  const result = await pool.query<IcebreakerState>(
    'SELECT completed, profiled, goal, interest_domain AS "interestDomain", nickname, recommendations_pending AS "recommendationsPending" FROM icebreaker_profiles WHERE owner_id = $1',
    [ownerId],
  );
  return (
    result.rows[0] ?? {
      completed: false,
      profiled: false,
      recommendationsPending: false,
      goal: null,
      interestDomain: null,
      nickname: null,
    }
  );
}

export async function getIcebreakerCourse(
  owner: OwnerPrincipal,
  courseId: string,
): Promise<IcebreakerCourse | null> {
  const store = await getOwnerScopedDocumentStore(owner);
  const stage = await store.loadStage(courseId);
  if (!stage) return null;
  const hook = icebreakerHookSchema.safeParse(stage.icebreakerHook);
  return { name: stage.name, hook: hook.success ? hook.data : null };
}

/** One interaction per kind per visit, including retries after a lost response. */
export async function recordIcebreakerEvent(
  ownerId: string,
  event: IcebreakerEvent,
): Promise<void> {
  const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
  await pool.query(
    `WITH recorded AS (
       INSERT INTO icebreaker_events (owner_id, session_id, event_type, entry_type, teacher_assigned, course_id, domain, elapsed_ms)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT DO NOTHING
       RETURNING owner_id, event_type, domain, course_id
     )
     INSERT INTO icebreaker_profiles AS profile (owner_id, completed, interest_domain)
       SELECT owner_id, event_type IN ('skip', 'complete'),
              CASE WHEN event_type = 'select' AND course_id IS NULL THEN domain END
       FROM recorded WHERE event_type IN ('select', 'skip', 'complete')
     ON CONFLICT (owner_id) DO UPDATE SET
       completed = profile.completed OR EXCLUDED.completed,
       interest_domain = CASE WHEN profile.profiled THEN profile.interest_domain
                              ELSE COALESCE(EXCLUDED.interest_domain, profile.interest_domain) END`,
    [
      ownerId,
      event.sessionId,
      event.type,
      event.entryType,
      event.teacherAssigned,
      event.courseId ?? null,
      event.domain ?? null,
      event.elapsedMs,
    ],
  );
}

/** Finalize once; a delayed retry cannot overwrite a later settings change. */
export async function saveIcebreakerProfile(
  ownerId: string,
  profile: IcebreakerProfile,
): Promise<void> {
  const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
  await pool.query(
    `INSERT INTO icebreaker_profiles AS current (owner_id, completed, profiled, goal, interest_domain, nickname, recommendations_pending, recommendation_session_id)
     VALUES ($1, TRUE, TRUE, $2, $3, $4, $8, CASE WHEN $8 THEN COALESCE($9, (
       SELECT session_id FROM icebreaker_events
       WHERE owner_id=$1 AND entry_type='home' AND course_id IS NULL AND event_type IN ('skip','complete')
       ORDER BY recorded_at DESC, session_id DESC LIMIT 1
     )) END)
     ON CONFLICT (owner_id) DO UPDATE SET
       completed = TRUE, profiled = TRUE, recommendations_pending = EXCLUDED.recommendations_pending,
       recommendation_session_id = EXCLUDED.recommendation_session_id,
       goal = CASE WHEN $5 THEN EXCLUDED.goal ELSE current.goal END,
       interest_domain = CASE WHEN $6 THEN EXCLUDED.interest_domain ELSE current.interest_domain END,
       nickname = CASE WHEN $7 THEN EXCLUDED.nickname ELSE current.nickname END
     WHERE NOT current.profiled`,
    [
      ownerId,
      profile.goal ?? null,
      profile.interestDomain ?? null,
      profile.nickname ?? null,
      profile.goal !== undefined,
      profile.interestDomain !== undefined,
      profile.nickname !== undefined,
      profile.requestRecommendations === true,
      profile.recommendationSessionId ?? null,
    ],
  );
}

export async function updateLearnerGoal(ownerId: string, goal: string | null): Promise<void> {
  const { pool } = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
  await pool.query(
    `INSERT INTO icebreaker_profiles (owner_id, goal) VALUES ($1, $2)
     ON CONFLICT (owner_id) DO UPDATE SET goal = EXCLUDED.goal`,
    [ownerId, goal],
  );
}
