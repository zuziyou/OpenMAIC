import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/auth/metax/[action]/route';
import { metaxOwnerAuthMethod } from '@/lib/server/identity/host/metax-owner';
import {
  METAX_SESSION_COOKIE,
  metaxAuthOrigin,
  metaxReturnPath,
} from '@/lib/server/identity/host/metax-session';

const origin = 'https://metax.example';
const token = '10000000-0000-4000-8000-000000000000-0123456789abcdef0123456789abcdef';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('MetaX account integration', () => {
  it('requires HTTPS for a non-loopback account origin', () => {
    vi.stubEnv('XINZHI_METAX_AUTH_ORIGIN', origin);
    expect(metaxAuthOrigin()).toBe(origin);
    vi.stubEnv('XINZHI_METAX_AUTH_ORIGIN', 'http://127.0.0.1:4310');
    expect(metaxAuthOrigin()).toBe('http://127.0.0.1:4310');
    vi.stubEnv('XINZHI_METAX_AUTH_ORIGIN', 'http://metax.example');
    expect(metaxAuthOrigin).toThrow('HTTPS origin');
  });

  it('preserves a workspace deep link and rejects external login destinations', () => {
    expect(metaxReturnPath('/workspace?view=materials')).toBe('/workspace?view=materials');
    for (const path of [
      '//example.com',
      '/a/..//example.com',
      '/a/%2e%2e//example.com',
      '/api/health',
      '/register',
      '/login/',
    ]) {
      expect(metaxReturnPath(path)).toBe('/workspace');
    }
  });

  it('uses the verified upstream account as the owner and refuses a revoked session', async () => {
    const fetchAuth = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ username: 'Learner A', learnerId: 'learner-a', role: 'learner' }),
      )
      .mockResolvedValueOnce(Response.json({ username: null, learnerId: null, role: null }));
    vi.stubGlobal('fetch', fetchAuth);
    const method = metaxOwnerAuthMethod(origin);
    const headers = new Headers({ cookie: `${METAX_SESSION_COOKIE}=${token}` });

    expect(await method.authenticate({ headers })).toMatchObject({
      status: 'authenticated',
      principal: {
        ownerId: 'metax-learner-a',
        kind: 'user',
        assurance: 'verified',
        roles: new Set(),
      },
    });
    const [url, options] = fetchAuth.mock.calls[0];
    expect(url).toBe(`${origin}/api/auth/session`);
    expect(options.headers.get('cookie')).toBe(`garden_session=${token}`);
    expect(options.redirect).toBe('manual');
    expect(options.cache).toBe('no-store');
    expect(await method.authenticate({ headers })).toEqual({ status: 'invalid' });
  });
});

function register(fields: Record<string, string>, requestOrigin = 'https://xinzhi.example') {
  vi.stubEnv('XINZHI_METAX_AUTH_ORIGIN', origin);
  return POST(
    new NextRequest('https://xinzhi.example/api/auth/metax/register', {
      method: 'POST',
      headers: {
        origin: requestOrigin,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(fields),
    }),
    { params: Promise.resolve({ action: 'register' }) },
  );
}

describe('MetaX account registration', () => {
  it('registers upstream and verifies the issued session before signing the browser in', async () => {
    const fetchAuth = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 303,
          headers: { location: '/teaching', 'set-cookie': `garden_session=${token}; HttpOnly` },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ username: 'teacher-a', learnerId: 'fictional-id', role: 'teacher' }),
      );
    vi.stubGlobal('fetch', fetchAuth);
    const response = await register({
      username: 'teacher-a',
      password: 'synthetic-password',
      registrationRole: 'teacher',
      next: '/workspace?view=materials',
      bind: '1',
    });

    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/workspace?view=materials');
    expect(response.cookies.get(METAX_SESSION_COOKIE)?.httpOnly).toBe(true);
    const [url, options] = fetchAuth.mock.calls[0];
    expect(url).toBe(`${origin}/api/auth/register`);
    expect(options.headers.get('origin')).toBe(origin);
    expect(Object.fromEntries(options.body)).toEqual({
      username: 'teacher-a',
      password: 'synthetic-password',
      registrationRole: 'teacher',
    });
    expect(fetchAuth.mock.calls[1][0]).toBe(`${origin}/api/auth/session`);
  });

  it('reports a duplicate username without creating a session', async () => {
    const fetchAuth = vi.fn().mockResolvedValue(
      new Response(null, {
        status: 303,
        headers: { location: '/register?error=username-taken' },
      }),
    );
    vi.stubGlobal('fetch', fetchAuth);
    const response = await register({ username: 'learner-a', password: 'synthetic-password' });
    expect(response.headers.get('location')).toMatch(/^\/register\?error=username-taken&/);
    expect(response.cookies.get(METAX_SESSION_COOKIE)).toBeUndefined();
  });

  it('requires the existing admin code and refuses cross-origin submissions', async () => {
    const fetchAuth = vi.fn();
    vi.stubGlobal('fetch', fetchAuth);
    const fields = {
      username: 'fictional-admin',
      password: 'synthetic-password',
      registrationRole: 'admin',
    };
    expect((await register(fields)).headers.get('location')).toMatch(
      /^\/register\?error=admin-code&/,
    );
    expect((await register(fields, 'https://other.example')).status).toBe(403);
    expect(fetchAuth).not.toHaveBeenCalled();
  });
});
