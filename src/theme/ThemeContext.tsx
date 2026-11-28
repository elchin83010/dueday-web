import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { AppTheme, ThemeMode } from '../types/models';
import {
  getSavedAppTheme,
  getSavedThemeMode,
  saveAppTheme,
  saveThemeMode,
} from '../utils/settingsStorage';
import { applyThemeTokensToRoot } from './themeSpecs';

interface ThemeContextValue {
  appTheme: AppTheme;
  mode: ThemeMode;
  resolvedTheme: 'light' | 'dark';
  setAppTheme: (theme: AppTheme) => void;
  setMode: (mode: ThemeMode) => void;
  toggleQuickTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function getSystemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [appTheme, setAppThemeState] = useState<AppTheme>(() => getSavedAppTheme());
  const [mode, setModeState] = useState<ThemeMode>(() => getSavedThemeMode());
  const [systemTheme, setSystemTheme] = useState<'light' | 'dark'>(() => getSystemTheme());

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemTheme(e.matches ? 'dark' : 'light');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme: 'light' | 'dark' = mode === 'system' ? systemTheme : mode;

  useEffect(() => {
    applyThemeTokensToRoot(appTheme, resolvedTheme === 'dark');
  }, [appTheme, resolvedTheme]);

  const setAppTheme = useCallback((next: AppTheme) => {
    setAppThemeState(next);
    saveAppTheme(next);
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    saveThemeMode(next);
  }, []);

  const toggleQuickTheme = useCallback(() => {
    const next: ThemeMode = resolvedTheme === 'dark' ? 'light' : 'dark';
    setModeState(next);
    saveThemeMode(next);
  }, [resolvedTheme]);

  const value = useMemo(
    () => ({ appTheme, mode, resolvedTheme, setAppTheme, setMode, toggleQuickTheme }),
    [appTheme, mode, resolvedTheme, setAppTheme, setMode, toggleQuickTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return ctx;
}
