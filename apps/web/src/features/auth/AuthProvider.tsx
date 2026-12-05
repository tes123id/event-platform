/* eslint-disable react-refresh/only-export-components */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AuthUser, LoginRequest, LoginResult, RegisterRequest } from '@event-platform/shared';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { apiFetch, ApiError } from '../../lib/api';

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (input: LoginRequest) => Promise<LoginResult>;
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

    async function login(input: LoginRequest): Promise<LoginResult> {
      const response = await apiFetch<LoginResult>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(input),
      });

      if (response.data.user) {
        queryClient.setQueryData(['auth', 'me'], response.data.user);
      }

      return response.data;
    }

    async function completeTwoFactor(challengeToken: string, code: string): Promise<AuthUser> {
      const response = await apiFetch<{ user: AuthUser }>('/auth/2fa/verify', {
        method: 'POST',
        body: JSON.stringify({ challengeToken, code }),
      });
      queryClient.setQueryData(['auth', 'me'], response.data.user);
      return response.data.user;
    }

    async function register(input: RegisterRequest): Promise<AuthUser> {
      const response = await apiFetch<{ user: AuthUser }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      queryClient.setQueryData(['auth', 'me'], response.data.user);
      return response.data.user;
    }

    async function logout(): Promise<void> {
      try {
        await apiFetch<{ loggedOut: boolean }>('/auth/logout', { method: 'POST' });
      } finally {
        queryClient.setQueryData(['auth', 'me'], null);
        queryClient.removeQueries({ queryKey: ['admin'] });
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
