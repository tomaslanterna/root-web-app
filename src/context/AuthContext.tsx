'use client';

import React, { createContext, useCallback, useContext, useMemo, useState, useEffect, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { revokePushForLogout } from '@/services/notifications';
import type { AuthUser as User } from '@/types/auth';
import { api } from '@/lib/api';
import { forgetAllLocalPosts } from '@/lib/localPosts';
import { forgetRsvps } from '@/lib/knownRsvps';
import { forgetSearch } from '@/lib/searchMemory';
import { clearNativeSession, syncNativeSession } from '@/lib/nativeSession';

interface AuthContextType {
  user: User | null;
  token: string | null;
  login: (token: string, user: User) => void;
  logout: () => Promise<void>;
  /** Borra la sesión local sin llamar a la API (por ejemplo, después de eliminar la cuenta el token ya no vale). */
  clearSession: () => void;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      // Load browser storage after hydration.
      const storedToken = localStorage.getItem('root_jwt_token');
      const storedUser = localStorage.getItem('root_user');

      if (storedToken && storedUser) {
        try {
          setToken(storedToken);
          setUser(JSON.parse(storedUser));
        } catch (e) {
          console.error('Error parsing stored user data', e);
        }
      }
      setIsLoading(false);
    });
    return () => { active = false; };
  }, []);

  const login = useCallback((newToken: string, newUser: User) => {
    setToken(newToken);
    setUser(newUser);
    localStorage.setItem('root_jwt_token', newToken);
    localStorage.setItem('root_user', JSON.stringify(newUser));
  }, []);

  // El registro push nativo se limpia solo: usePushNotifications lo da de baja cuando el token pasa a null.
  const clearSession = useCallback(() => {
    setToken(null);
    setUser(null);
    localStorage.removeItem('root_jwt_token');
    localStorage.removeItem('root_user');
    forgetAllLocalPosts();
    forgetRsvps();
    forgetSearch();
  }, []);

  const logout = useCallback(async () => {
    await revokePushForLogout();
    clearSession();
    router.push('/login');
  }, [router, clearSession]);

  // La app nativa pide live-status al abrirse sin esperar a esta página (con mala señal puede no cargar): para eso
  // necesita la sesión. Ver src/lib/nativeSession.ts. Se espera a leer localStorage para no borrarla al arrancar.
  useEffect(() => {
    if (isLoading) return;
    if (token && user) {
      syncNativeSession({
        token,
        userId: user.id,
        username: user.username,
        apiBaseUrl: api.defaults.baseURL,
      });
    } else {
      clearNativeSession();
    }
  }, [isLoading, token, user]);

  // Estable entre renders: los ~40 componentes que usan useAuth solo se vuelven a dibujar si cambia la sesión.
  const value = useMemo(
    () => ({ user, token, login, logout, clearSession, isLoading }),
    [user, token, login, logout, clearSession, isLoading],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
