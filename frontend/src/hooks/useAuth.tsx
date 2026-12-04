'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { invalidateApiCache } from '@/services/apiClient';
import { authService } from '@/services/authService';
import type { SafeUser } from '@/types/auth';

type PortalScope = 'ADMIN' | 'EMPLOYEE' | 'GENERAL';

interface AuthContextValue {
  user: SafeUser | null;
  loading: boolean;
  refreshUser: () => Promise<SafeUser | null>;
  setUser: (user: SafeUser | null) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function getPortalScope(pathname: string): PortalScope {
  if (pathname.startsWith('/admin')) return 'ADMIN';
  if (pathname.startsWith('/employee')) return 'EMPLOYEE';
  return 'GENERAL';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const portalScope = getPortalScope(pathname);

  const [user, setUserState] = useState<SafeUser | null>(null);
  const [resolvedScope, setResolvedScope] = useState<PortalScope | null>(null);
  const [loading, setLoading] = useState(true);

  const setUser = useCallback(
    (nextUser: SafeUser | null) => {
      setUserState(nextUser);
      setResolvedScope(portalScope);
    },
    [portalScope]
  );

  const refreshUser = useCallback(async () => {
    try {
      const current = await authService.getMe();
      setUserState(current);
      setResolvedScope(portalScope);
      return current;
    } catch {
      setUserState(null);
      setResolvedScope(portalScope);
      return null;
    } finally {
      setLoading(false);
    }
  }, [portalScope]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    authService
      .getMe()
      .then((current) => {
        if (!active) return;
        setUserState(current);
        setResolvedScope(portalScope);
      })
      .catch(() => {
        if (!active) return;
        setUserState(null);
        setResolvedScope(portalScope);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [portalScope]);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } finally {
      invalidateApiCache();
      setUserState(null);
      setResolvedScope(portalScope);
    }
  }, [portalScope]);

  // Prevent a stale user from another portal (e.g. EMPLOYEE) from triggering
  // a premature redirect on the first render after navigating to /admin/*.
  const isScopeSynced = resolvedScope === portalScope;
  const effectiveUser = isScopeSynced ? user : null;
  const effectiveLoading = loading || !isScopeSynced;

  return (
    <AuthContext.Provider
      value={{
        user: effectiveUser,
        loading: effectiveLoading,
        refreshUser,
        setUser,
        logout
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
