'use client';

import { createContext, useContext, type ReactNode } from 'react';

/** The first visit occupies the home content area. Only the game takes over its chrome. */
export const FirstVisitHomeContext = createContext<{
  immersive: boolean;
  content: ReactNode;
} | null>(null);
export const useFirstVisitHome = () => useContext(FirstVisitHomeContext);
