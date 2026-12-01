import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { GET, PATCH, POST } from '@/app/api/icebreaker/route';
import { getServerPersistenceProvider } from '@/lib/persistence/server-provider';
import { getOwnerScopedDocumentStore } from '@/lib/server/agent-runtime/owner-scoped-documents';
import { configureOwnerAuthentication, OWNER_ROLES } from '@/lib/server/identity';
import { resetOwnerAuthenticationForTests } from '@/lib/server/identity/registry';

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
