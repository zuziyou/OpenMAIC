import type { CourseStart, CourseStartSource } from './recommendations';

export async function startRecommendedCourse(
  courseId: string,
  source: CourseStartSource,
  signal?: AbortSignal,
): Promise<CourseStart> {
  const response = await fetch('/api/icebreaker/recommendations', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ courseId, source }),
    signal,
  });
  if (!response.ok) throw new Error('Course start failed');
  return response.json();
}

export function recommendedCourseDestination(result: CourseStart) {
  const path = `/classroom/${encodeURIComponent(result.courseId)}`;
  return result.newlyEnrolled ? `${path}?scene=${encodeURIComponent(result.firstSceneId)}` : path;
}
