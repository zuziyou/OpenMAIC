import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DEFAULT_BRAND } from '@/lib/brand/brand-config';
import {
  isMetaxRole,
  metaxAuthOrigin,
  metaxReturnPath,
} from '@/lib/server/identity/host/metax-session';

const ERROR_MESSAGES: Record<string, string> = {
  'bad-credentials': '账号或密码不正确，请重新输入。',
  'role-mismatch': '请选择该芯智账号对应的身份。',
  locked: '尝试次数过多，请稍后再登录。',
  unavailable: '芯智账号服务暂时不可用，请稍后再试。',
  logout: '已退出此浏览器。芯智账号服务暂时无法确认会话撤销。',
};

const INPUT =
  'w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string; role?: string }>;
}) {
  if (!metaxAuthOrigin()) notFound();
  const { error, next, role } = await searchParams;
  const message = error && Object.hasOwn(ERROR_MESSAGES, error) ? ERROR_MESSAGES[error] : null;
  const afterLogin = metaxReturnPath(next);
  const registrationLink = new URLSearchParams({
    next: afterLogin,
    role: isMetaxRole(role) ? role : 'learner',
  });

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
        <h1 className="mb-6 text-2xl font-semibold">使用芯智账号登录</h1>
        {message && (
          <p
            role="alert"
            className="mb-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {message}
          </p>
        )}
        <form action="/api/auth/metax/login" method="post" className="space-y-4">
          <input type="hidden" name="next" value={afterLogin} />
          <label className="block space-y-1.5 text-sm font-medium">
            <span>账号</span>
            <input
              name="username"
              autoComplete="username"
              required
              maxLength={254}
              className={INPUT}
            />
          </label>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>密码</span>
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              required
              maxLength={1024}
              className={INPUT}
            />
          </label>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>身份</span>
            <select
              name="loginRole"
              defaultValue={isMetaxRole(role) ? role : 'learner'}
              className={INPUT}
            >
              <option value="learner">学员</option>
              <option value="teacher">教师</option>
              <option value="admin">管理员</option>
            </select>
          </label>
          <button
            type="submit"
            className="mt-2 w-full rounded-xl bg-[#0867b7] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#075b9f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            登录
          </button>
        </form>
        <p className="mt-5 text-center text-sm text-muted-foreground">
          还没有账号？{' '}
          <Link
            href={`/register?${registrationLink}`}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            注册芯智账号
          </Link>
        </p>
      </section>
    </main>
  );
}
