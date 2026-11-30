import { NextRequest, NextResponse } from 'next/server';

import {
  DEPRECATED_PROVIDER_HEADERS,
  PROVIDER_MIGRATION_URL,
} from '@/lib/config/provider-migration';

import { isAgentRuntimeConfigured, isWorkbenchEnabled } from '@/lib/config/feature-flags';
import { verifyAccessTokenEdge } from '@/lib/server/access-token-edge';
import {
  METAX_SESSION_COOKIE,
  metaxAuthOrigin,
  metaxReturnPath,
  readMetaxAccount,
} from '@/lib/server/identity/host/metax-session';
import {
  anonymousOwnerForNavigation,
  type NavigationIdentity,
} from '@/lib/server/identity/navigation';

/**
 * Let the request through, carrying the anonymous owner a page request
 * establishes: the cookie is set on the page response, and the forwarded
 * request carries it too, so the page and every request it sends resolve one
 * owner (see `lib/server/identity/navigation.ts`).
 */
function next(request: NextRequest, identity: NavigationIdentity | undefined): NextResponse {
  if (!identity) return NextResponse.next();
  const headers = new Headers(request.headers);
  headers.set('cookie', identity.requestCookie);
  const response = NextResponse.next({ request: { headers } });
  response.headers.append('set-cookie', identity.setCookie);
  return response;
}

function isMetaxPublicPath(pathname: string): boolean {
  return (
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/api/auth/metax/login' ||
    pathname === '/api/auth/metax/register' ||
    pathname === '/api/auth/metax/logout' ||
    pathname === '/api/health' ||
    pathname.startsWith('/api/access-code/') ||
    /^\/(?:avatars|code-editor|guide-course|vendor)\//.test(pathname) ||
    /^\/(?:apple-icon\.png|logo-horizontal\.png|xinzhi-mark\.png|openmaic-(?:share-logo|mark)\.png|comfyui-workflow\.json)$/.test(
      pathname,
    )
  );
}

function metaxLoginRequired(request: NextRequest, unavailable: boolean): NextResponse {
  const { pathname, search } = request.nextUrl;
  const headers = { 'cache-control': 'no-store' };
  if (/^\/api(?:\/|$)/.test(pathname)) {
    return NextResponse.json(
      {
        success: false,
        errorCode: unavailable ? 'AUTH_UNAVAILABLE' : 'UNAUTHORIZED',
        error: unavailable ? '芯智账号服务暂时不可用。' : '请先登录芯智账号。',
      },
      { status: unavailable ? 503 : 401, headers },
    );
  }
  const params = new URLSearchParams({ next: metaxReturnPath(pathname + search) });
  if (unavailable) params.set('error', 'unavailable');
  const loginUrl = request.nextUrl.clone();
  loginUrl.pathname = '/login';
  loginUrl.search = params.toString();
  return NextResponse.redirect(loginUrl, { status: 307, headers });
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // This machine-only route verifies its own signed gateway request in Node.
  if (pathname === '/api/sandbox/preview/resolve') return NextResponse.next();

  // Return an actual server-side 404 when either half of the workbench is off.
  // Edge middleware cannot reliably inspect server-only deployment variables,
  // so it enforces the public gate and leaves the complete runtime/database
  // check to Node. A Node-hosted middleware uses the same gate as startup.
  const canInspectServerRuntime = process.env.NEXT_RUNTIME !== 'edge';
  const workbenchEnabled =
    isWorkbenchEnabled() && (!canInspectServerRuntime || isAgentRuntimeConfigured());
  if (!workbenchEnabled && (pathname === '/workbench' || pathname.startsWith('/workbench/'))) {
    return new NextResponse('Not found', { status: 404 });
  }

  const metaxOrigin = metaxAuthOrigin();
  if (metaxOrigin && !isMetaxPublicPath(pathname)) {
    try {
      const token = request.cookies.get(METAX_SESSION_COOKIE)?.value;
      if (!(await readMetaxAccount(metaxOrigin, token))) return metaxLoginRequired(request, false);
    } catch {
      return metaxLoginRequired(request, true);
    }
  }

  // One anonymous owner per browser, established on the page response before
  // any API request can mint its own.
  const identity = metaxOrigin
    ? undefined
    : anonymousOwnerForNavigation({ method: request.method, headers: request.headers, pathname });

  // Keep the existing access gate ahead of migration errors.
  const forward = () => {
    if (pathname.startsWith('/api/') && pathname !== '/api/health') {
      const deprecated = DEPRECATED_PROVIDER_HEADERS.filter((name) => request.headers.has(name));
      if (deprecated.length) {
        return NextResponse.json(
          {
            success: false,
            errorCode: 'INVALID_REQUEST',
            error: `Remove deprecated provider headers: ${deprecated.join(', ')}. Configure providers and slots in OpenMAIC instead. Migration: ${PROVIDER_MIGRATION_URL}`,
          },
          { status: 400 },
        );
      }
    }
    return next(request, identity);
  };

  const accessCode = process.env.ACCESS_CODE;
  if (!accessCode) {
    return forward();
  }

  // Whitelist: access-code endpoints, health check
  if (
    pathname.startsWith('/api/access-code/') ||
    pathname === '/api/health' ||
    pathname === '/api/auth/metax/logout'
  ) {
    return forward();
  }

  // Check cookie — validate HMAC signature, not just existence
  const cookie = request.cookies.get('openmaic_access');
  if (cookie?.value && (await verifyAccessTokenEdge(cookie.value, accessCode))) {
    return forward();
  }

  // API requests without valid cookie → 401
  if (pathname.startsWith('/api/')) {
    return NextResponse.json(
      { success: false, errorCode: 'INVALID_REQUEST', error: 'Access code required' },
      { status: 401 },
    );
  }

  // Page requests → let through, frontend shows modal
  return next(request, identity);
}

export const config = {
  // The duplex machine route authenticates its signed descriptor itself. Middleware
  // forwarding buffers POST bodies and would deadlock a bidirectional stream.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|logos/|api/sandbox/preview/tunnel$).*)'],
};
