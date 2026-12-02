import { z } from 'zod';
import { capBodyStream } from '@/lib/server/capped-stream';
import {
  dismissCourseRecommendations,
  getCourseCatalog,
  getCourseRecommendations,
  startRecommendedCourse,
} from '@/lib/server/course-recommendations';
import { isIcebreakerLearner } from '@/lib/server/icebreaker';
import { withRequestOwner } from '@/lib/server/identity/with-owner';

export const runtime = 'nodejs';
const start = z
  .object({
    courseId: z
      .string()
      .min(1)
      .max(256)
      .refine((id) => id.isWellFormed() && !id.includes('\0')),
    source: z.enum(['recommendation', 'course-link', 'catalog']),
  })
  .strict();

export function GET(request: Request) {
  return withRequestOwner(request, async (owner, headers) => {
    if (!isIcebreakerLearner(owner)) return new Response(null, { status: 403, headers });
    headers.set('cache-control', 'private, no-store');
    return Response.json(
      new URL(request.url).searchParams.get('catalog') === '1'
        ? { courses: await getCourseCatalog(owner.ownerId) }
        : await getCourseRecommendations(owner.ownerId),
      { headers },
    );
  });
}

export function POST(request: Request) {
  return withRequestOwner(request, async (owner, headers) => {
    if (!isIcebreakerLearner(owner)) return new Response(null, { status: 403, headers });
    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json')
      return new Response(null, { status: 415, headers });
    if (!request.body) return new Response(null, { status: 400, headers });
    const capped = capBodyStream(request.body, 4096);
    const args = start.safeParse(await new Response(capped.stream).json().catch(() => null));
    if (capped.exceeded()) return new Response(null, { status: 413, headers });
    if (!args.success) return new Response(null, { status: 400, headers });
    const course = await startRecommendedCourse(
      owner.ownerId,
      args.data.courseId,
      args.data.source,
    );
    if (!course) return new Response(null, { status: 404, headers });
    return Response.json(course, { headers });
  });
}

export function DELETE(request: Request) {
  return withRequestOwner(request, async (owner, headers) => {
    if (!isIcebreakerLearner(owner)) return new Response(null, { status: 403, headers });
    await dismissCourseRecommendations(owner.ownerId);
    return new Response(null, { status: 204, headers });
  });
}
