import { games } from '@/components/icebreaker/games';
import type {
  CourseRecommendations,
  CourseStart,
  CourseStartSource,
  RecommendedCourse,
} from '@/lib/icebreaker/recommendations';
import { icebreakerHookSchema } from '@/lib/icebreaker/types';
import { isQueryableSegment } from '@/lib/persistence/document-access';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { getIcebreakerState } from '@/lib/server/icebreaker';

const persistence = () => getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
const available = 'm.is_public AND m.deleted_at IS NULL AND m.generation_complete';

interface Candidate extends RecommendedCourse {
  firstTitle: string;
  hookId: string | null;
  hookText: string;
}

async function candidates(ownerId: string): Promise<Candidate[]> {
  const { pool } = await persistence();
  const { rows } = await pool.query<{
    id: string;
    name: string;
    description: string | null;
    hook: unknown;
    firstSceneId: string;
    firstTitle: string | null;
    sceneCount: number;
    enrolled: boolean;
  }>(
    `SELECT d.id, d.name, d.description, d.data->'icebreakerHook' AS hook,
             first.id AS "firstSceneId", first.title AS "firstTitle", first.total AS "sceneCount",
             EXISTS(SELECT 1 FROM learner_course_enrollments e WHERE e.stage_id=d.id AND e.owner_id=$1) AS enrolled
      FROM stage_meta m JOIN document_stages d ON d.id=m.stage_id
      CROSS JOIN LATERAL (
        SELECT s.id, s.data->>'title' AS title, (COUNT(*) OVER ())::integer AS total
        FROM document_scenes s WHERE s.stage_id=d.id ORDER BY s.scene_order, s.id LIMIT 1
      ) first
      WHERE ${available}
      ORDER BY m.published_at DESC NULLS LAST, d.id`,
    [ownerId],
  );
  return rows.map(({ hook: raw, firstTitle, ...row }) => {
    const hook = icebreakerHookSchema.safeParse(raw).data;
    return {
      ...row,
      firstTitle: firstTitle ?? '',
      domain: hook?.domain ?? null,
      reason: '',
      hookId: hook?.id ?? null,
      hookText: hook
        ? [hook.question, hook.context, hook.explanation].filter(Boolean).join(' ')
        : '',
    };
  });
}

function card({
  firstTitle: _firstTitle,
  hookId: _hookId,
  hookText: _hookText,
  ...course
}: Candidate): RecommendedCourse {
  return course;
}

export async function getCourseCatalog(ownerId: string): Promise<RecommendedCourse[]> {
  return (await candidates(ownerId)).map(card);
}

// These are the four authored home games. A broad domain like finance or AI
// is insufficient evidence that the first lesson explains this exact puzzle.
const topics: Record<string, string[][]> = {
  'bond-price': [
    ['国债', '债券', 'bond'],
    ['利率', '收益率', '久期', '价格', 'interest rate', 'yield', 'duration', 'price'],
  ],
  'duplicate-refund': [
    ['退款', '支付', 'refund', 'payment'],
    ['重试', '重复', '幂等', 'retry', 'duplicate', 'idempot'],
  ],
  'shorter-queue': [
    ['排队', '队列', 'queue'],
    ['等待', '服务时间', '长短', '人数', 'wait', 'service time'],
  ],
  'game-frames': [
    ['游戏', 'game'],
    ['帧率', '帧数', '输入延迟', '帧时间', '延迟', 'frame rate', 'fps', 'latency'],
  ],
};

const goalTerms: Record<string, string[]> = {
  课程要求: ['课程要求', '基础', '必修', '作业', '考核', '考试', '入门', 'fundamentals', 'exam'],
  工作要用: [
    '工作',
    '实务',
    '实操',
    '实战',
    '业务',
    '项目',
    '职场',
    '职业',
    'workplace',
    'practical',
  ],
  想换方向: ['转行', '职业', '入门', '零基础', '岗位', '职场', 'career', 'beginner'],
  就是好奇: ['好奇', '日常', '生活', '趣味', '现象', '探索', '入门', 'everyday', 'discover'],
};

const normalize = (value: string) => value.normalize('NFKC').toLowerCase();
function keywords(goal: string | null) {
  if (!goal) return [];
  if (Object.hasOwn(goalTerms, goal)) return goalTerms[goal];
  const words = new Intl.Segmenter('zh', { granularity: 'word' }).segment(normalize(goal));
  return [
    ...new Set([
      normalize(goal),
      ...Array.from(words)
        .filter(
          (w) =>
            w.isWordLike &&
            w.segment.length > 1 &&
            !['希望', '想要', '需要', '学习', '了解', '学会', '可以', '通过', '为了'].includes(
              w.segment,
            ),
        )
        .map((w) => w.segment),
    ]),
  ];
}

/** Resolve the visit captured at profile completion, including late mobile delivery. */
async function playedDomain(ownerId: string): Promise<string | null> {
  const { pool } = await persistence();
  const { rows } = await pool.query<{ domain: string }>(
    `
    SELECT r.domain FROM icebreaker_profiles p
    JOIN icebreaker_events r ON r.owner_id=p.owner_id AND r.session_id=p.recommendation_session_id
    JOIN icebreaker_events s ON s.owner_id=r.owner_id AND s.session_id=r.session_id
    WHERE p.owner_id=$1 AND r.event_type='reveal' AND s.event_type='select' AND r.domain=s.domain
      AND r.entry_type='home' AND s.entry_type='home' AND r.course_id IS NULL AND s.course_id IS NULL`,
    [ownerId],
  );
  return rows[0]?.domain ?? null;
}

export async function getCourseRecommendations(ownerId: string): Promise<CourseRecommendations> {
  const [profile, catalog, domain] = await Promise.all([
    getIcebreakerState(ownerId),
    candidates(ownerId),
    playedDomain(ownerId),
  ]);
  const options = catalog.filter((c) => !c.enrolled);
  if (!profile.profiled || !options.length) return { mode: 'empty', courses: [] };
  const game = games.find((g) => g.domain === domain);
  if (game) {
    const terms = topics[game.id];
    const matched =
      options.find((c) => c.hookId === game.id) ??
      options.find((c) => {
        const first = normalize(c.hookText + ' ' + c.firstTitle);
        return terms?.every((group) => group.some((term) => first.includes(term)));
      });
    if (matched)
      return {
        mode: 'matched',
        courses: [
          {
            ...card(matched),
            reason: `刚才那局的答案就在这门课里，从「${matched.firstTitle || matched.name}」开始。`,
          },
        ],
      };
  }
  const terms = keywords(profile.goal);
  const ranked = options.map((course) => {
    const searchable = normalize(
      [course.name, course.description, course.domain, course.firstTitle].filter(Boolean).join(' '),
    );
    const evidence = terms.filter((term) => searchable.includes(term));
    const interest = Boolean(
      profile.interestDomain && searchable.includes(normalize(profile.interestDomain)),
    );
    let reason = `可以先从「${course.firstTitle || course.name}」开始，看看是否适合你。`;
    if (evidence.length)
      reason = `你提到「${profile.goal}」，课程涉及「${evidence[0]}」，可以从「${course.firstTitle || course.name}」入手。`;
    else if (interest)
      reason = `你喜欢「${profile.interestDomain}」，可以从「${course.firstTitle || course.name}」试起。`;
    else if (profile.goal)
      reason = `暂未找到直接对应「${profile.goal}」的课程。可以先看看「${course.firstTitle || course.name}」。`;
    return { course: { ...card(course), reason }, score: evidence.length * 2 + Number(interest) };
  });
  ranked.sort((a, b) => b.score - a.score);
  const relevant = ranked.filter((c) => c.score >= (ranked[0].score >= 2 ? 2 : 1));
  return {
    mode: 'goals',
    courses: (relevant.length ? relevant.slice(0, 2) : ranked.slice(0, 1)).map((c) => c.course),
  };
}

export async function isLearnerEnrolled(ownerId: string, courseId: string): Promise<boolean> {
  if (!isQueryableSegment(courseId)) return false;
  const { pool } = await persistence();
  const { rows } = await pool.query(
    'SELECT 1 FROM learner_course_enrollments WHERE owner_id=$1 AND stage_id=$2',
    [ownerId, courseId],
  );
  return rows.length > 0;
}

export async function dismissCourseRecommendations(ownerId: string) {
  const { pool } = await persistence();
  await pool.query(
    'UPDATE icebreaker_profiles SET recommendations_pending=FALSE WHERE owner_id=$1 AND recommendations_pending',
    [ownerId],
  );
}

export async function startRecommendedCourse(
  ownerId: string,
  courseId: string,
  source: CourseStartSource,
): Promise<CourseStart | null> {
  const { withTransaction } = await persistence();
  return withTransaction(async (tx) => {
    // Share-lock the publication row through the enrollment write. A concurrent
    // withdrawal either wins first (404) or follows a valid, committed start.
    const { rows } = await tx.query<{ firstSceneId: string }>(
      `
      SELECT s.id AS "firstSceneId" FROM stage_meta m
      JOIN document_scenes s ON s.stage_id=m.stage_id
      WHERE m.stage_id=$1 AND ${available}
        AND EXISTS (SELECT 1 FROM icebreaker_profiles p WHERE p.owner_id=$2 AND p.profiled)
      ORDER BY s.scene_order,s.id LIMIT 1 FOR SHARE OF m,s`,
      [courseId, ownerId],
    );
    if (!rows[0]) return null;
    const added = await tx.query(
      `INSERT INTO learner_course_enrollments(owner_id,stage_id,source)
      VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING stage_id`,
      [ownerId, courseId, source],
    );
    await tx.query(
      'UPDATE icebreaker_profiles SET recommendations_pending=FALSE WHERE owner_id=$1 AND recommendations_pending',
      [ownerId],
    );
    return { courseId, firstSceneId: rows[0].firstSceneId, newlyEnrolled: added.rows.length > 0 };
  });
}
