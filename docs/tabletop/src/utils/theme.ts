import { useCallback, useEffect, useState } from 'react';

export type VttTheme = 'theme-dark' | 'theme-light';

export function getStoredTheme(): VttTheme {
  if (typeof window === 'undefined') return 'theme-dark';
  try {
    return window.localStorage.getItem('theme') === 'theme-light' ? 'theme-light' : 'theme-dark';
  } catch {
    return 'theme-dark';
  }
}

export function applyTheme(theme: VttTheme): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem('theme', theme);
  } catch {
    // Ignore storage quota / privacy mode restrictions
  }
  const root = document.documentElement;
  root.classList.remove('theme-dark', 'theme-light', 'dark');
  root.classList.add(theme);
  if (theme === 'theme-dark') {
    root.classList.add('dark');
  }
  window.dispatchEvent(new CustomEvent('vtt-theme-change', { detail: theme }));
}

export function useVttTheme() {
  const [theme, setThemeState] = useState<VttTheme>(getStoredTheme);

  useEffect(() => {
    const sync = () => setThemeState(getStoredTheme());
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<VttTheme>).detail;
      if (detail === 'theme-dark' || detail === 'theme-light') {
        setThemeState(detail);
      }
    };
    window.addEventListener('storage', sync);
    window.addEventListener('vtt-theme-change', onCustom);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('vtt-theme-change', onCustom);
    };
  }, []);

  const toggleTheme = useCallback(() => {
    const next: VttTheme = getStoredTheme() === 'theme-light' ? 'theme-dark' : 'theme-light';
    applyTheme(next);
    setThemeState(next);
  }, []);

  return { theme, toggleTheme };
}
