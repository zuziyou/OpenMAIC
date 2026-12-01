import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { GET, POST } from '@/app/api/icebreaker/route';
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
const request = (owner: string, body?: unknown, query = '') =>
  new Request('http://localhost/api/icebreaker' + query, {
    method: body ? 'POST' : 'GET',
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
  });
  const rows = await db.query(
    "SELECT event_type, domain, elapsed_ms FROM icebreaker_events WHERE owner_id='alice' ORDER BY elapsed_ms,event_type",
  );
  expect(rows.rows).toEqual([
    { event_type: 'enter', domain: null, elapsed_ms: 2 },
    { event_type: 'select', domain: '商业金融', elapsed_ms: 2 },
    { event_type: 'skip', domain: '商业金融', elapsed_ms: 3000 },
  ]);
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
    interestDomain: 'AI 科技',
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
    interestDomain: null,
  });
  expect((await POST(request('bob', { ...event, type: 'select' }))).status).toBe(400);
  expect((await POST(request('teacher', { ...event, type: 'enter' }))).status).toBe(403);
});
