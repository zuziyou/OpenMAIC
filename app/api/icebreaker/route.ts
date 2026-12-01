import { icebreakerEventSchema } from '@/lib/icebreaker/types';
import {
  getIcebreakerCourse,
  getIcebreakerState,
  isIcebreakerLearner,
  recordIcebreakerEvent,
} from '@/lib/server/icebreaker';
import { withRequestOwner } from '@/lib/server/identity/with-owner';
import { capBodyStream } from '@/lib/server/capped-stream';

export const runtime = 'nodejs';

export function GET(request: Request) {
  return withRequestOwner(request, async (owner, headers) => {
    if (!isIcebreakerLearner(owner)) return new Response(null, { status: 403, headers });
    const courseId = new URL(request.url).searchParams.get('courseId');
    const [state, course] = await Promise.all([
      getIcebreakerState(owner.ownerId),
      courseId ? getIcebreakerCourse(owner, courseId) : undefined,
    ]);
    headers.set('cache-control', 'private, no-store');
    return Response.json({ ...state, course }, { headers });
  });
}

export function POST(request: Request) {
  return withRequestOwner(request, async (owner, headers) => {
    if (!isIcebreakerLearner(owner)) return new Response(null, { status: 403, headers });
    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json')
      return new Response(null, { status: 415, headers });
    if (!request.body) return new Response(null, { status: 400, headers });
    const capped = capBodyStream(request.body, 8192);
    const body: unknown = await new Response(capped.stream).json().catch(() => null);
    if (capped.exceeded()) return new Response(null, { status: 413, headers });
    const event = icebreakerEventSchema.safeParse(body);
    if (!event.success) return new Response(null, { status: 400, headers });
    await recordIcebreakerEvent(owner.ownerId, event.data);
    return new Response(null, { status: 204, headers });
  });
}
