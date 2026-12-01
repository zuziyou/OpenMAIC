import { ClassroomSurface } from '@/components/classroom/ClassroomSurface';
import { LearnerEntry } from '@/components/icebreaker/LearnerEntry';
import type { EntryQuery } from '@/lib/icebreaker/entry';

export default async function ClassroomDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<EntryQuery>;
}) {
  const { id } = await params;
  return (
    <LearnerEntry searchParams={searchParams} classroomId={id}>
      <ClassroomSurface classroomId={id} variant="page" />
    </LearnerEntry>
  );
}
