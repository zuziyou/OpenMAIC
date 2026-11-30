import { NextRequest, NextResponse } from 'next/server';
import { cookiesAreSecure } from '@/lib/server/cookie-secure';
import {
  fetchMetaxAuth,
  isMetaxRole,
  isMetaxSessionToken,
  metaxAuthOrigin,
  metaxReturnPath,
  METAX_SESSION_COOKIE,
  METAX_UPSTREAM_COOKIE,
  readMetaxAccount,
} from '@/lib/server/identity/host/metax-session';

export const runtime = 'nodejs';

const ACCOUNT_ERRORS = {
  login: ['bad-credentials', 'role-mismatch', 'locked'],
  register: ['invalid', 'invalid-role', 'username-taken', 'reserved-username', 'admin-code'],
};

function redirectTo(path: string) {
  return new NextResponse(null, {
    status: 303,
    headers: { location: path, 'cache-control': 'no-store' },
  });
}

function cookieOptions(request: NextRequest) {
  return {
    path: '/',
    httpOnly: true,
    secure: request.nextUrl.protocol === 'https:' || cookiesAreSecure(),
    sameSite: 'lax' as const,
  };
}

function hasSameOrigin(request: NextRequest) {
  const host = request.headers.get('host') ?? request.nextUrl.host;
  const site = request.headers.get('sec-fetch-site');
  return (
    (site === null || site === 'same-origin') &&
    request.headers.get('origin') === `${request.nextUrl.protocol}//${host}`
  );
}

async function startAccountSession(
  request: NextRequest,
  origin: string,
  action: 'login' | 'register',
  previousToken?: string,
) {
  if (!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) {
    return new NextResponse(null, { status: 415 });
  }
  const form = await request.formData().catch(() => null);
  const username = String(form?.get('username') ?? '').trim();
  const password = String(form?.get('password') ?? '');
  const registering = action === 'register';
  const roleField = registering ? 'registrationRole' : 'loginRole';
  const role = form?.get(roleField) ?? 'learner';
  const next = metaxReturnPath(form?.get('next'));
  const fail = (error: string) =>
    redirectTo(
      `/${action}?${new URLSearchParams({
        error,
        role: isMetaxRole(role) ? role : 'learner',
        next,
      })}`,
    );
  if (registering) {
    if (
      username.length < 2 ||
      username.length > 191 ||
      password.length < 6 ||
      password.length > 128
    ) {
      return fail('invalid');
    }
  } else if (!username || username.length > 254 || !password || password.length > 1024) {
    return fail('bad-credentials');
  }
  if (!isMetaxRole(role)) return fail(registering ? 'invalid-role' : 'role-mismatch');

  const body = new URLSearchParams({ username, password, [roleField]: role });
  if (registering && role === 'admin') {
    const code = String(form?.get('adminRegistrationCode') ?? '');
    if (!code || code.length > 256) return fail('admin-code');
    body.set('adminRegistrationCode', code);
  }

  try {
    const result = await fetchMetaxAuth(origin, action, previousToken, body);
    const location = result.headers.get('location');
    if (result.status !== 303 || !location) return fail('unavailable');

    const cookie = result.headers
      .getSetCookie()
      .find((part) => part.startsWith(`${METAX_UPSTREAM_COOKIE}=`));
    const token = cookie?.split(';', 1)[0].slice(METAX_UPSTREAM_COOKIE.length + 1);
    if (!isMetaxSessionToken(token)) {
      const error = new URL(location, origin).searchParams.get('error');
      return fail(error && ACCOUNT_ERRORS[action].includes(error) ? error : 'unavailable');
    }

    const account = await readMetaxAccount(origin, token);
    if (!account || account.role !== role) return fail('unavailable');
    const response = redirectTo(next);
    response.cookies.set(METAX_SESSION_COOKIE, token, {
      ...cookieOptions(request),
      maxAge: 30 * 24 * 60 * 60,
    });
    return response;
  } catch {
    return fail('unavailable');
  }
}

async function logout(request: NextRequest, origin: string, token?: string) {
  let revoked = true;
  if (isMetaxSessionToken(token)) {
    try {
      const result = await fetchMetaxAuth(origin, 'logout', token);
      const location = result.headers.get('location');
      revoked =
        result.status === 303 && !!location && new URL(location, origin).pathname === '/login';
    } catch {
      revoked = false;
    }
  }
  const response = redirectTo(revoked ? '/login' : '/login?error=logout');
  response.cookies.set(METAX_SESSION_COOKIE, '', { ...cookieOptions(request), maxAge: 0 });
  return response;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ action: string }> },
) {
  const origin = metaxAuthOrigin();
  const { action } = await params;
  if (!origin || (action !== 'login' && action !== 'register' && action !== 'logout')) {
    return new NextResponse(null, { status: 404 });
  }
  if (!hasSameOrigin(request)) return new NextResponse(null, { status: 403 });
  const token = request.cookies.get(METAX_SESSION_COOKIE)?.value;
  return action === 'logout'
    ? logout(request, origin, token)
    : startAccountSession(request, origin, action, token);
}
