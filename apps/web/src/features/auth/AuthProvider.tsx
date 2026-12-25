/* eslint-disable react-refresh/only-export-components */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { startAuthentication } from '@simplewebauthn/browser';
import type { AuthUser, LoginRequest, LoginResult, RegisterRequest } from '@event-platform/shared';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { apiFetch, ApiError } from '../../lib/api';
import { markExplicitLogout } from './explicit-logout';

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (input: LoginRequest) => Promise<LoginResult>;
  loginWithPasskey: (email?: string) => Promise<AuthUser>;
  completeTwoFactor: (challengeToken: string, code: string) => Promise<AuthUser>;
  register: (input: RegisterRequest) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function fetchCurrentUser(): Promise<AuthUser | null> {
  try {
    const response = await apiFetch<{ user: AuthUser | null }>('/auth/me');
    return response.data.user;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return null;
    }
    throw error;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const meQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: fetchCurrentUser,
    staleTime: 30_000,
    retry: false,
  });

  const value = useMemo<AuthContextValue>(() => {
    const user = meQuery.data ?? null;

    function clearUserDataCache() {
      queryClient.removeQueries({
        predicate: (query) => {
          const scope = query.queryKey[0];
          return scope !== 'auth' && scope !== 'branding';
        },
      });
      queryClient.getMutationCache().clear();
    }

    async function login(input: LoginRequest): Promise<LoginResult> {
      const response = await apiFetch<LoginResult>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(input),
      });

      clearUserDataCache();

      if (response.data.user) {
        queryClient.setQueryData(['auth', 'me'], response.data.user);
      } else {
        queryClient.setQueryData(['auth', 'me'], null);
      }

      return response.data;
    }

    async function loginWithPasskey(email?: string): Promise<AuthUser> {
      const optionsResponse = await apiFetch<{
        challengeId: string;
        options: Parameters<typeof startAuthentication>[0]['optionsJSON'];
      }>('/auth/passkeys/login/options', {
        method: 'POST',
        body: JSON.stringify(email ? { email } : {}),
      });

      const credential = await startAuthentication({
        optionsJSON: optionsResponse.data.options,
      });

      const verifyResponse = await apiFetch<{ user: AuthUser }>('/auth/passkeys/login/verify', {
        method: 'POST',
        body: JSON.stringify({
          challengeId: optionsResponse.data.challengeId,
          response: credential,
        }),
      });

      clearUserDataCache();
      queryClient.setQueryData(['auth', 'me'], verifyResponse.data.user);
      return verifyResponse.data.user;
    }

    async function completeTwoFactor(challengeToken: string, code: string): Promise<AuthUser> {
      const response = await apiFetch<{ user: AuthUser }>('/auth/2fa/verify', {
        method: 'POST',
        body: JSON.stringify({ challengeToken, code }),
      });
      clearUserDataCache();
      queryClient.setQueryData(['auth', 'me'], response.data.user);
      return response.data.user;
    }

    async function register(input: RegisterRequest): Promise<AuthUser> {
      const response = await apiFetch<{ user: AuthUser }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      clearUserDataCache();
      queryClient.setQueryData(['auth', 'me'], response.data.user);
      return response.data.user;
    }

    async function logout(): Promise<void> {
      markExplicitLogout();

      try {
        await apiFetch<{ loggedOut: boolean }>('/auth/logout', { method: 'POST' });
      } finally {
        clearUserDataCache();
        queryClient.setQueryData(['auth', 'me'], null);
      }
    }

    async function refresh(): Promise<void> {
      await meQuery.refetch();
    }

    return {
      user,
      isLoading: meQuery.isLoading,
      isAuthenticated: Boolean(user),
      login,
      loginWithPasskey,
      completeTwoFactor,
      register,
      logout,
      refresh,
    };
  }, [meQuery, queryClient]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth harus dipakai di dalam AuthProvider.');
  }

  return context;
}
