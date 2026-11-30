import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DEFAULT_BRAND } from '@/lib/brand/brand-config';
import {
  isMetaxRole,
  METAX_ROLES,
  metaxAuthOrigin,
  metaxReturnPath,
} from '@/lib/server/identity/host/metax-session';

const ROLE_LABELS = { learner: '学员', teacher: '教师', admin: '管理员' };

const ERROR_MESSAGES: Record<string, string> = {
  invalid: '请输入有效的邮箱或账号，密码为 6–128 位。',
  'invalid-role': '请选择要注册的身份。',
  'username-taken': '这个邮箱或账号已被占用。已有账号可直接登录。',
  'reserved-username': '该账号名已被预留，请换一个。',
  'admin-code': '管理员注册码无效，或当前服务未开放管理员注册。',
  unavailable: '暂时无法确认注册结果。若账号已创建，可从登录页进入。',
};

const INPUT =
  'w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring';

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string; role?: string }>;
}) {
  if (!metaxAuthOrigin()) notFound();
  const { error, next, role } = await searchParams;
  const selectedRole = isMetaxRole(role) ? role : 'learner';
  const afterRegister = metaxReturnPath(next);
  const message = error && Object.hasOwn(ERROR_MESSAGES, error) ? ERROR_MESSAGES[error] : null;

  return (
    <main className="grid min-h-dvh place-items-center bg-muted/40 px-4 py-10">
      <section className="w-full max-w-md rounded-3xl border bg-card px-7 py-8 text-card-foreground shadow-sm sm:px-9">
        <Image
          src={DEFAULT_BRAND.logoSrc}
          alt={DEFAULT_BRAND.productName}
          width={155}
          height={36}
          priority
          className="mb-6 h-auto w-36"
        />
        <h1 className="mb-5 text-2xl font-semibold">注册芯智账号</h1>
        <nav
          aria-label="注册身份"
          className="mb-5 grid grid-cols-3 rounded-xl border bg-muted/40 p-1 text-center text-sm"
        >
          {METAX_ROLES.map((value) => (
            <Link
              key={value}
              href={`/register?${new URLSearchParams({ role: value, next: afterRegister })}`}
              aria-current={value === selectedRole ? 'page' : undefined}
              className={
                value === selectedRole
                  ? 'rounded-lg bg-background px-2 py-2 font-semibold text-primary shadow-sm'
                  : 'rounded-lg px-2 py-2 text-muted-foreground hover:bg-background hover:text-foreground'
              }
            >
              {ROLE_LABELS[value]}
            </Link>
          ))}
        </nav>
        {message && (
          <p
            role="alert"
            className="mb-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {message}
          </p>
        )}
        <form action="/api/auth/metax/register" method="post" className="space-y-4">
          <input type="hidden" name="next" value={afterRegister} />
          <input type="hidden" name="registrationRole" value={selectedRole} />
          <label className="block space-y-1.5 text-sm font-medium">
            <span>邮箱或账号</span>
            <input
              name="username"
              autoComplete="username"
              spellCheck={false}
              required
              minLength={2}
              maxLength={191}
              className={INPUT}
            />
          </label>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>密码</span>
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              maxLength={128}
              className={INPUT}
            />
          </label>
          {selectedRole === 'admin' && (
            <label className="block space-y-1.5 text-sm font-medium">
              <span>管理员注册码</span>
              <input
                name="adminRegistrationCode"
                type="password"
                autoComplete="off"
                required
                maxLength={256}
                className={INPUT}
              />
            </label>
          )}
          <button
            type="submit"
            className="mt-2 w-full rounded-xl bg-[#0867b7] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#075b9f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            注册并登录
          </button>
        </form>
        <p className="mt-5 text-center text-sm text-muted-foreground">
          已有账号？{' '}
          <Link
            href={`/login?${new URLSearchParams({ role: selectedRole, next: afterRegister })}`}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            返回登录
          </Link>
        </p>
      </section>
    </main>
  );
}
