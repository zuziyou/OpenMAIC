import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, type ReactElement } from 'react';
import { LearnerEntry } from '@/components/icebreaker/LearnerEntry';
import { WorkspaceEntry } from '@/components/workbench/WorkspaceEntry';
import type { EntryQuery } from '@/lib/icebreaker/entry';

const mocks = vi.hoisted(() => ({
  resolve: vi.fn(),
  state: vi.fn(),
  course: vi.fn(),
  learner: vi.fn(),
}));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/config/feature-flags', () => ({ isServerPersistenceConfigured: () => true }));
vi.mock('@/lib/workbench/entry-gate', () => ({ isWorkbenchEntryEnabled: () => true }));
vi.mock('@/components/workbench/WorkspaceEntry', () => ({ WorkspaceEntry: () => null }));
vi.mock('@/app/classic-home', () => ({ ClassicHomePage: () => null }));
vi.mock('@/lib/server/identity/resolve', () => ({ readPageOwner: mocks.resolve }));
vi.mock('@/lib/server/icebreaker', () => ({
  isIcebreakerLearner: mocks.learner,
  getIcebreakerState: mocks.state,
  getIcebreakerCourse: mocks.course,
}));
vi.mock('@/components/icebreaker/IcebreakerVisit', () => ({ IcebreakerVisit: () => null }));

const destination = createElement('main', null, 'Destination');
const fresh = {
  completed: false,
  profiled: false,
  interestDomain: null,
  goal: null,
  nickname: null,
};
const principal = { ownerId: 'learner-a' };
const visit = async (query: EntryQuery = {}, classroomId?: string) =>
  (await LearnerEntry({
    searchParams: Promise.resolve(query),
    classroomId,
    children: destination,
  })) as ReactElement<{
    entry: { entryType: string; teacherAssigned: boolean };
    state: typeof fresh | null;
    children: unknown;
  }>;

describe('first-visit entry routing', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.resolve.mockResolvedValue(principal);
    mocks.learner.mockReturnValue(true);
    mocks.state.mockResolvedValue(fresh);
  });

  it('hosts the first visit inside the home page and keeps that destination after profiling', async () => {
    expect((await visit()).props).toMatchObject({
      state: fresh,
      children: destination,
      entry: { entryType: 'home' },
    });
    mocks.state.mockResolvedValue({ ...fresh, profiled: true, completed: true });
    expect((await visit()).props.children).toBe(destination);
  });

  it('keeps the original page when there is no existing host identity', async () => {
    mocks.resolve.mockResolvedValue(null);
    expect(await visit()).toBe(destination);
    expect(mocks.state).not.toHaveBeenCalled();
    expect(mocks.course).not.toHaveBeenCalled();
  });

  it('carries a teacher’s assigned course into onboarding and preserves the existing missing-course screen', async () => {
    const course = { name: '公司金融', hook: { id: 'compound-return' } };
    mocks.course.mockResolvedValue(course);
    const result = await visit({ entry: 'course', assigned: '1' }, 'finance');
    expect(mocks.course).toHaveBeenCalledWith(principal, 'finance');
    expect(result.props).toMatchObject({
      course,
      children: expect.objectContaining({ type: WorkspaceEntry }),
      entry: { entryType: 'course', teacherAssigned: true },
    });
    mocks.course.mockResolvedValue(null);
    expect((await visit({ course: 'missing' })).props.children).toBe(destination);
  });

  it.each(['reminder', 'weekly'])(
    'records %s and lets the destination display directly',
    async (entry) => {
      expect(
        (await visit({ entry, assigned: '0', scene: 'second' }, 'finance')).props,
      ).toMatchObject({
        state: null,
        children: destination,
        entry: { entryType: entry, teacherAssigned: false },
      });
      expect(mocks.state).not.toHaveBeenCalled();
      expect(mocks.course).not.toHaveBeenCalled();
    },
  );

  it('leaves teachers and existing workbench conversation links in their original views', async () => {
    expect(await visit({ session: 'conversation' })).toBe(destination);
    mocks.learner.mockReturnValue(false);
    expect(await visit()).toBe(destination);
    expect(mocks.state).not.toHaveBeenCalled();
  });
});
