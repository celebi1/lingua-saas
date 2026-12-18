import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Role, UserDto } from '../api/types';

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: UserDto | null;
  setAuth: (accessToken: string, refreshToken: string, user: UserDto) => void;
  setTokens: (accessToken: string, refreshToken: string) => void;
  setUser: (user: UserDto) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      refreshToken: null,
      user: null,
      setAuth: (accessToken, refreshToken, user) =>
        set({ accessToken, refreshToken, user }),
      setTokens: (accessToken, refreshToken) =>
        set({ accessToken, refreshToken }),
      setUser: (user) => set({ user }),
      logout: () => set({ accessToken: null, refreshToken: null, user: null }),
    }),
    {
      name: 'lingua-auth',
    },
  ),
);

export function defaultRouteForRole(role: Role): string {
  switch (role) {
    case 'SuperAdmin':
      return '/admin/tenants';
    case 'Director':
      return '/director';
    case 'Teacher':
      return '/teacher';
    case 'Student':
      return '/student';
    case 'Parent':
      return '/parent';
  }
}
