'use client';

import { useRef, useSyncExternalStore, type ReactNode } from 'react';
import { modelSettingsClient } from '@/lib/model-settings/client';
import { WorkbenchShellExtensionsProvider } from '@/lib/workbench/shell-extensions';

export function XinzhiWorkbenchProvider({
  username,
  hasLearnerProfile,
  children,
}: {
  username?: string;
  hasLearnerProfile: boolean;
  children: ReactNode;
}) {
  const logoutForm = useRef<HTMLFormElement>(null);
  const { view } = useSyncExternalStore(
    modelSettingsClient.subscribe,
    modelSettingsClient.getState,
    modelSettingsClient.getState,
  );
  const model = view?.slots.find((slot) => slot.slot === 'llm')?.effective;

  return (
    <WorkbenchShellExtensionsProvider
      value={
        username
          ? {
              identity: {
                signedIn: true,
                name: username,
                hasLearnerProfile,
                onSignOut: () => logoutForm.current?.requestSubmit(),
              },
              accountSummary: model?.status === 'assigned' ? model.modelId : undefined,
            }
          : undefined
      }
    >
      {username && <form ref={logoutForm} method="post" action="/api/auth/metax/logout" hidden />}
      {children}
    </WorkbenchShellExtensionsProvider>
  );
}
