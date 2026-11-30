export const METAX_SESSION_COOKIE = 'xinzhi_metax_session';
export const METAX_UPSTREAM_COOKIE = 'garden_session';

export const METAX_ROLES = ['learner', 'teacher', 'admin'] as const;
type MetaxRole = (typeof METAX_ROLES)[number];

export interface MetaxAccount {
  username: string;
  learnerId: string;
  role: MetaxRole;
}

export function isMetaxRole(value: unknown): value is MetaxRole {
  return METAX_ROLES.some((role) => role === value);
}

export function metaxAuthOrigin(): string | undefined {
  const value = process.env.XINZHI_METAX_AUTH_ORIGIN?.trim();
  if (!value) return undefined;
  const url = URL.parse(value);
  const loopback = url && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (
    !url ||
    (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('XINZHI_METAX_AUTH_ORIGIN must be an HTTPS origin or loopback HTTP origin.');
  }
  return url.origin;
}

export function readMetaxCookie(headers: Headers): string | undefined {
  return headers
    .get('cookie')
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${METAX_SESSION_COOKIE}=`))
    ?.slice(METAX_SESSION_COOKIE.length + 1);
}

export function isMetaxSessionToken(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9-]{36}-[a-f0-9]{32}$/i.test(value);
}

export function fetchMetaxAuth(
  origin: string,
  action: 'session' | 'login' | 'register' | 'logout',
  token?: string,
  body?: URLSearchParams,
): Promise<Response> {
  const headers = new Headers();
  if (action !== 'session') headers.set('origin', origin);
  if (isMetaxSessionToken(token)) headers.set('cookie', `${METAX_UPSTREAM_COOKIE}=${token}`);
  return fetch(`${origin}/api/auth/${action}`, {
    method: action === 'session' ? 'GET' : 'POST',
    headers,
    body,
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(7000),
  });
}

export async function readMetaxAccount(
  origin: string,
  token: string | undefined,
): Promise<MetaxAccount | null> {
  if (!isMetaxSessionToken(token)) return null;
  const response = await fetchMetaxAuth(origin, 'session', token);
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('MetaX session service is unavailable.');

  const account = await response.json();
  if (account?.username === null && account.learnerId === null && account.role === null)
    return null;
  if (
    typeof account?.username !== 'string' ||
    !account.username.trim() ||
    typeof account.learnerId !== 'string' ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(account.learnerId) ||
    !isMetaxRole(account.role)
  ) {
    throw new Error('MetaX session service returned an invalid account.');
  }
  return { username: account.username, learnerId: account.learnerId, role: account.role };
}

export function metaxReturnPath(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || /[\\\x00-\x1f\x7f]/.test(value)) {
    return '/workspace';
  }
  const base = 'https://xinzhi.invalid';
  const target = URL.parse(value, base);
  if (
    !target ||
    target.origin !== base ||
    target.pathname.startsWith('//') ||
    /^\/(?:login|register)\/?$/.test(target.pathname) ||
    /^\/api(?:\/|$)/.test(target.pathname)
  ) {
    return '/workspace';
  }
  return `${target.pathname}${target.search}`;
}
