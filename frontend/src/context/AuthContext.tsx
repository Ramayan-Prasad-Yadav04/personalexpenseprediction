import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiRequest, getStoredToken, isUsingLocalMode, setStoredToken } from '../lib/api';
import type { TokenResponse, User } from '../types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    monthly_income: number;
    savings_goal: number;
  }) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const LOGOUT_FLAG = 'artha_signed_out';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = async () => {
    const token = getStoredToken();
    const explicitlySignedOut = localStorage.getItem(LOGOUT_FLAG) === '1';

    if (!token) {
      // Auto-open dashboard straight away when no backend login wall is needed
      if (!explicitlySignedOut && isUsingLocalMode()) {
        try {
          const res = await apiRequest<TokenResponse>('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email: 'demo@expenseai.in', password: '' }),
          });
          setStoredToken(res.access_token);
          setUser(res.user);
        } catch {
          setUser(null);
        }
      } else {
        setUser(null);
      }
      setLoading(false);
      return;
    }

    try {
      const me = await apiRequest<User>('/api/auth/me');
      setUser(me);
    } catch {
      // Even if old token expired, enter seamlessly in local mode
      if (isUsingLocalMode()) {
        const res = await apiRequest<TokenResponse>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: 'demo@expenseai.in', password: '' }),
        });
        setStoredToken(res.access_token);
        setUser(res.user);
      } else {
        setStoredToken(null);
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const login = async (email: string, password: string) => {
    localStorage.removeItem(LOGOUT_FLAG);
    const res = await apiRequest<TokenResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(res.access_token);
    setUser(res.user);
  };

  const register = async (payload: {
    name: string;
    email: string;
    password: string;
    monthly_income: number;
    savings_goal: number;
  }) => {
    localStorage.removeItem(LOGOUT_FLAG);
    const res = await apiRequest<TokenResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setStoredToken(res.access_token);
    setUser(res.user);
  };

  const logout = () => {
    localStorage.setItem(LOGOUT_FLAG, '1');
    setStoredToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
