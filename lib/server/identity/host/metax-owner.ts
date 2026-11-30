import { OWNER_ROLES, type OwnerAuthMethod } from '@/lib/server/identity';
import { readMetaxAccount, readMetaxCookie } from './metax-session';

export function metaxOwnerAuthMethod(origin: string): OwnerAuthMethod {
  return {
    name: 'metax-session',
    async authenticate({ headers }) {
      const token = readMetaxCookie(headers);
      if (token === undefined) return { status: 'not-applicable' };
      const account = await readMetaxAccount(origin, token);
      if (!account) return { status: 'invalid' };

      const roles = new Set<string>();
      if (account.role !== 'learner') roles.add(OWNER_ROLES.coursePublish);
      if (account.role === 'admin') roles.add(OWNER_ROLES.admin);
      return {
        status: 'authenticated',
        principal: {
          ownerId: `metax-${account.learnerId}`,
          kind: 'user',
          assurance: 'verified',
          roles,
          channel: 'web',
        },
      };
    },
  };
}
