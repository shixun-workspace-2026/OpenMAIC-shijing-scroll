'use client';

import { createContext, useContext, useEffect, type ReactNode } from 'react';

type Theme = 'light' | 'dark' | 'system';

interface ThemeContextType {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  resolvedTheme: 'light' | 'dark';
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function applyLightTheme() {
  document.documentElement.classList.remove('dark');
  document.documentElement.style.colorScheme = 'light';
  try {
    localStorage.removeItem('theme');
  } catch {
    // Browser storage can be blocked without affecting the fixed theme.
  }
}

// Keep the renderer context API stable while the interface has one fixed style.
const LIGHT_THEME: ThemeContextType = {
  theme: 'light',
  resolvedTheme: 'light',
  setTheme: applyLightTheme,
};

export function ThemeProvider({ children }: { children: ReactNode }) {
  useEffect(applyLightTheme, []);
  return <ThemeContext.Provider value={LIGHT_THEME}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return context;
}
