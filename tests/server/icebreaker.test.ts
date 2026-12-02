import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { GET, PATCH, POST } from '@/app/api/icebreaker/route';
import {
  GET as recommendations,
  POST as start,
  DELETE as dismiss,
} from '@/app/api/icebreaker/recommendations/route';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { getOwnerScopedDocumentStore } from '@/lib/server/agent-runtime/owner-scoped-documents';
import { configureOwnerAuthentication, OWNER_ROLES } from '@/lib/server/identity';
import { resetOwnerAuthenticationForTests } from '@/lib/server/identity/registry';
import { isLearnerEnrolled } from '@/lib/server/course-recommendations';

const db = new PGlite();
const account = (ownerId: string) => ({
  ownerId,
  kind: 'user' as const,
  assurance: 'verified' as const,
  roles: new Set(ownerId === 'teacher' ? [OWNER_ROLES.coursePublish] : []),
});
const request = (owner: string, body?: unknown, query = '', method = body ? 'POST' : 'GET') =>
  new Request('http://localhost/api/icebreaker' + query, {
    method,
    headers: { 'x-test-user': owner, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
const event = { sessionId: 'visit-1', entryType: 'home', teacherAssigned: false, elapsedMs: 2 };

beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', 'postgres://icebreaker-test');
  vi.stubEnv('ASSET_S3_BUCKET', '');
  await db.waitReady;
  const query = (sql: string, params?: unknown[]) => db.query(sql, params);
  await getServerPersistenceProvider(
    process.env.DATABASE_URL!,
    () =>
      ({
        query,
        connect: async () => ({ query, release() {} }),
        end: () => db.close(),
      }) as never,
  );
  configureOwnerAuthentication({
    methods: [
      {
        name: 'test',
        authenticate: async ({ headers }) => ({
          status: 'authenticated',
          principal: account(headers.get('x-test-user')!),
        }),
      },
    ],
  });
});

afterAll(async () => {
  resetOwnerAuthenticationForTests();
  vi.unstubAllEnvs();
  await db.close();
});

it('persists a selection immediately for its own learner and counts each visit event once', async () => {
  const select = { ...event, type: 'select', domain: '商业金融', ownerId: 'forged' };
  for (const record of [{ ...event, type: 'enter' }, select, select])
    expect((await POST(request('alice', record))).status).toBe(204);
  expect(await (await GET(request('alice'))).json()).toMatchObject({
    completed: false,
    interestDomain: '商业金融',
  });
  expect(await (await GET(request('forged'))).json()).toMatchObject({
    completed: false,
    interestDomain: null,
  });
  await POST(request('alice', { ...event, type: 'skip', domain: '商业金融', elapsedMs: 3000 }));
  expect(await (await GET(request('alice'))).json()).toMatchObject({
    completed: true,
    profiled: false,
  });
  const rows = await db.query(
    "SELECT event_type, domain, elapsed_ms FROM icebreaker_events WHERE owner_id='alice' ORDER BY elapsed_ms,event_type",
  );
  expect(rows.rows).toEqual([
    { event_type: 'enter', domain: null, elapsed_ms: 2 },
    { event_type: 'select', domain: '商业金融', elapsed_ms: 2 },
    { event_type: 'skip', domain: '商业金融', elapsed_ms: 3000 },
  ]);
  await POST(request('alice', { type: 'profile', nickname: '安' }));
  expect(await (await GET(request('alice'))).json()).toMatchObject({
    completed: true,
    profiled: true,
    interestDomain: '商业金融',
    nickname: '安',
  });
  await POST(request('alice', { type: 'profile', interestDomain: null, nickname: '小安' }));
  await POST(request('alice', { ...select, sessionId: 'late-visit' }));
  expect(await (await GET(request('alice'))).json()).toMatchObject({
    interestDomain: '商业金融',
    nickname: '安',
  });
});

it('edits and forgets only the authenticated learner’s goal without advancing onboarding', async () => {
  const patch = (owner: string, body: unknown) => PATCH(request(owner, body, '', 'PATCH'));
  const initial = await patch('settings', { goal: '  课程要求  ' });
  expect(initial.status).toBe(200);
  expect(await initial.json()).toEqual({ goal: '课程要求' });
  await patch('skips-after-edit', { goal: '学会做预算' });
  await POST(
    request('skips-after-edit', { type: 'profile', interestDomain: null, nickname: null }),
  );
  expect(await (await GET(request('skips-after-edit'))).json()).toMatchObject({
    goal: '学会做预算',
    profiled: true,
  });
  expect(await (await GET(request('settings'))).json()).toMatchObject({
    goal: '课程要求',
    completed: false,
    profiled: false,
  });
  const finalProfile = {
    type: 'profile',
    goal: '工作要用',
    interestDomain: '商业金融',
    nickname: '阿远',
  };
  expect((await POST(request('settings', finalProfile))).status).toBe(204);
  for (const value of ['换方向', null, null]) {
    expect((await patch('settings', { goal: value })).status).toBe(200);
    expect(await (await GET(request('settings'))).json()).toEqual({
      goal: value,
      interestDomain: '商业金融',
      nickname: '阿远',
      completed: true,
      profiled: true,
      recommendationsPending: false,
    });
  }
  expect((await POST(request('settings', finalProfile))).status).toBe(204);
  expect(await (await GET(request('settings'))).json()).toMatchObject({ goal: null });
  for (const body of [
    {},
    { goal: ' ' },
    { goal: 'x'.repeat(301) },
    { goal: 'A', ownerId: 'settings' },
    { goal: 'A', profiled: true },
  ]) {
    expect((await patch('other-learner', body)).status).toBe(400);
  }
  expect((await patch('teacher', { goal: 'A' })).status).toBe(403);
  expect(await (await GET(request('other-learner'))).json()).toMatchObject({
    goal: null,
    profiled: false,
  });
});

it('retains a choice arriving after a skip and never reopens a completed visit', async () => {
  for (const record of [
    { ...event, type: 'skip', elapsedMs: 800 },
    { ...event, type: 'select', domain: 'AI 科技', elapsedMs: 300 },
    { ...event, type: 'enter', elapsedMs: 0 },
  ])
    expect((await POST(request('reordered', record))).status).toBe(204);
  expect(await (await GET(request('reordered'))).json()).toMatchObject({
    completed: true,
    profiled: false,
    interestDomain: 'AI 科技',
  });
  await POST(
    request('reordered', { type: 'profile', goal: '工作要用', interestDomain: '游戏影视' }),
  );
  await POST(
    request('reordered', { ...event, sessionId: 'other-tab', type: 'select', domain: '日常逻辑' }),
  );
  expect(await (await GET(request('reordered'))).json()).toMatchObject({
    completed: true,
    profiled: true,
    goal: '工作要用',
    interestDomain: '游戏影视',
  });
});

it('loads the class-authored hook without substituting any home item for an older course', async () => {
  const store = await getOwnerScopedDocumentStore(account('teacher'));
  const hook = {
    id: 'hook',
    domain: '电学',
    question: '两灯谁先亮？',
    context: '两根短导线长度略有差别。',
    options: ['近的', '几乎同时'],
    answerIndex: 1,
    explanation: '信号传播很快。',
  };
  for (const [id, data] of [
    ['current', { icebreakerHook: hook }],
    ['older', {}],
  ] as const) {
    await store.saveDocument({
      stage: { id, name: '本课', createdAt: 1, updatedAt: 1, ...data },
      scenes: [],
    });
  }
  for (const [courseId, value] of [
    ['current', { name: '本课', hook }],
    ['older', { name: '本课', hook: null }],
    ['missing', null],
  ] as const) {
    expect(
      await (await GET(request('bob', undefined, '?courseId=' + courseId))).json(),
    ).toMatchObject({ course: value });
  }
  expect((await GET(request('teacher'))).status).toBe(403);
  const incoming = {
    ...event,
    entryType: 'course',
    teacherAssigned: true,
    courseId: 'current',
    domain: '电学',
  };
  for (const type of ['enter', 'reveal', 'complete'])
    expect((await POST(request('bob', { ...incoming, type }))).status).toBe(204);
  expect(await (await GET(request('bob'))).json()).toMatchObject({
    completed: true,
    profiled: false,
    interestDomain: null,
  });
  expect((await POST(request('bob', { ...event, type: 'select' }))).status).toBe(400);
  expect((await POST(request('teacher', { ...event, type: 'enter' }))).status).toBe(403);
});

it('recommends only playable published courses, separates a played hook from an interest, and enrolls only on start', async () => {
  const store = await getOwnerScopedDocumentStore(account('teacher'));
  for (const [id, name, firstTitle, hookId, visibility] of [
    ['bond', '债券交易', '债券的贴现机制', 'bond-price', 'public'],
    ['work', '项目预算实务', '读一张预算表', 'budget', 'public'],
    ['finance', '商业金融导论', '现金流入门', 'finance', 'public'],
    ['private', '未刊私课', '私有课第一步', 'bond-price', 'private'],
    ['draft', '未完成草稿', '第一步', 'bond-price', 'draft'],
    ['withdrawn', '撤回课', '第一步', 'bond-price', 'withdrawn'],
    ['empty', '未生成场景的空壳', '', 'bond-price', 'public'],
  ] as const) {
    await store.saveDocument({
      stage: {
        id,
        name,
        description: name,
        createdAt: 1,
        updatedAt: 1,
        icebreakerHook: {
          id: hookId,
          domain: '商业金融',
          question: '请选择一个答案',
          options: ['甲', '乙'],
          answerIndex: 0,
          explanation: '用实例探索。',
        },
      },
      scenes: firstTitle
        ? [2, 1].map((order) => ({
            id: id + '-' + order,
            stageId: id,
            title: order === 1 ? firstTitle : '第二步',
            type: 'quiz' as const,
            order,
            content: { type: 'quiz' as const, questions: [] },
          }))
        : [],
    });
    await db.query(
      `UPDATE stage_meta SET is_public=$2,generation_complete=$3,deleted_at=CASE WHEN $4 THEN now() ELSE NULL END WHERE stage_id=$1`,
      [id, visibility !== 'private', visibility !== 'draft', visibility === 'withdrawn'],
    );
  }
  const finish = {
    type: 'profile',
    goal: '工作要用',
    interestDomain: '商业金融',
    requestRecommendations: true,
  };
  const see = async (user: string, query = '') =>
    (await recommendations(request(user, undefined, query))).json();
  const join = (user: string, courseId: string, source = 'recommendation') =>
    start(request(user, { courseId, source }));
  for (const [user, played] of [
    ['played', true],
    ['choice', false],
  ] as const) {
    for (const type of ['enter', 'select', ...(played ? ['reveal', 'complete'] : ['skip'])]) {
      expect((await POST(request(user, { ...event, type, domain: '商业金融' }))).status).toBe(204);
    }
    await POST(request(user, finish));
    expect(await (await GET(request(user))).json()).toMatchObject({ recommendationsPending: true });
  }
  expect(await see('played')).toMatchObject({
    mode: 'matched',
    courses: [
      {
        id: 'bond',
        firstSceneId: 'bond-1',
        sceneCount: 2,
        enrolled: false,
        reason: expect.stringContaining('刚才那局'),
      },
    ],
  });
  const fallback = await see('choice');
  expect(fallback.mode).toBe('goals');
  expect(fallback.courses.length).toBeLessThanOrEqual(2);
  expect(fallback.courses[0]).toMatchObject({
    id: 'work',
    reason: expect.stringContaining('工作要用'),
  });
  const before = await see('choice', '?catalog=1');
  expect(before.courses.map((c: { id: string }) => c.id).sort()).toEqual([
    'bond',
    'finance',
    'work',
  ]);
  expect(before.courses.every((c: { enrolled: boolean }) => !c.enrolled)).toBe(true);
  expect((await recommendations(request('teacher'))).status).toBe(403);
  for (const id of ['private', 'draft', 'withdrawn', 'empty', 'unknown']) {
    expect((await join('choice', id, 'course-link')).status).toBe(404);
    expect(await isLearnerEnrolled('choice', id)).toBe(false);
  }
  expect(await (await GET(request('choice'))).json()).toMatchObject({
    recommendationsPending: true,
  });
  expect(await (await join('played', 'bond')).json()).toEqual({
    courseId: 'bond',
    firstSceneId: 'bond-1',
    newlyEnrolled: true,
  });
  expect(await (await join('played', 'bond')).json()).toMatchObject({ newlyEnrolled: false });
  expect(await isLearnerEnrolled('played', 'bond')).toBe(true);
  expect(await isLearnerEnrolled('choice', 'bond')).toBe(false);
  expect(
    (await see('played', '?catalog=1')).courses.find((c: { id: string }) => c.id === 'bond')
      .enrolled,
  ).toBe(true);
  expect((await see('played')).courses.every((c: { enrolled: boolean }) => !c.enrolled)).toBe(true);
  expect(
    (await db.query("SELECT * FROM learner_course_enrollments WHERE owner_id='played'")).rows,
  ).toHaveLength(1);
  expect(
    (await db.query("SELECT * FROM runtime_sessions WHERE stage_id='bond'")).rows,
  ).toHaveLength(0);
  expect(await (await GET(request('played'))).json()).toMatchObject({
    recommendationsPending: false,
  });
  expect((await dismiss(request('choice', undefined, '', 'DELETE'))).status).toBe(204);
  await POST(request('choice', finish));
  expect(await (await GET(request('choice'))).json()).toMatchObject({
    recommendationsPending: false,
  });
  await POST(request('returning', { type: 'profile' }));
  expect(await (await GET(request('returning'))).json()).toMatchObject({
    recommendationsPending: false,
  });
  expect(await (await join('returning', 'work', 'course-link')).json()).toMatchObject({
    newlyEnrolled: true,
    firstSceneId: 'work-1',
  });
  await POST(
    request('course-link', { ...event, type: 'skip', entryType: 'course', courseId: 'bond' }),
  );
  await POST(request('course-link', { type: 'profile' }));
  expect(await (await GET(request('course-link'))).json()).toMatchObject({
    recommendationsPending: false,
  });

  // Concurrent keepalive delivery can put the profile ahead of the game's
  // events. A later visit or resubmitted profile must not change the bound game.
  await POST(request('two-tabs', { ...finish, recommendationSessionId: 'A' }));
  expect(await (await GET(request('two-tabs'))).json()).toMatchObject({
    recommendationsPending: true,
  });
  for (const [sessionId, domain] of [
    ['A', '商业金融'],
    ['B', '日常逻辑'],
  ] as const)
    for (const type of ['select', 'reveal', 'complete'])
      await POST(request('two-tabs', { ...event, sessionId, domain, type }));
  await POST(request('two-tabs', { ...finish, recommendationSessionId: 'B' }));
  expect(await see('two-tabs')).toMatchObject({ mode: 'matched', courses: [{ id: 'bond' }] });

  // A reloaded profile form has no current game id. Its fallback session is
  // fixed at submit time, even if another tab finishes after that point.
  for (const type of ['select', 'reveal', 'complete'])
    await POST(
      request('after-reload', { ...event, sessionId: 'before', domain: '商业金融', type }),
    );
  await POST(request('after-reload', finish));
  for (const type of ['select', 'reveal', 'complete'])
    await POST(request('after-reload', { ...event, sessionId: 'later', domain: '日常逻辑', type }));
  expect(await see('after-reload')).toMatchObject({ mode: 'matched', courses: [{ id: 'bond' }] });

  // Older authoring tools can use a different hook id. Only a specific lesson
  // topic, never the generic finance domain, is an acceptable alternative match.
  await db.query(
    `UPDATE document_stages SET data=jsonb_set(data,'{icebreakerHook,id}', '"other-id"') WHERE id='bond'`,
  );
  await db.query(
    `UPDATE document_scenes SET data=jsonb_set(data,'{title}', '"利率如何改变债券价格"') WHERE stage_id='bond' AND scene_order=1`,
  );
  await POST(request('topic', { ...event, type: 'select', domain: '商业金融' }));
  await POST(request('topic', { ...event, type: 'reveal', domain: '商业金融' }));
  await POST(request('topic', { ...event, type: 'complete', domain: '商业金融' }));
  await POST(request('topic', finish));
  expect(await see('topic')).toMatchObject({ mode: 'matched', courses: [{ id: 'bond' }] });
  await db.query("UPDATE stage_meta SET is_public=FALSE WHERE stage_id='bond'");
  expect(await see('topic')).toMatchObject({ mode: 'goals', courses: [{ id: 'work' }] });
  await db.query("UPDATE stage_meta SET is_public=FALSE WHERE stage_id IN ('work','finance')");
  expect(await see('topic')).toEqual({ mode: 'empty', courses: [] });
});
