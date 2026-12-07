import React from 'react';
import { Contrast } from 'lucide-react';
import { useVttTheme } from '../utils/theme';

interface ThemeToggleButtonProps {
  className?: string;
  showLabel?: boolean;
}

export const ThemeToggleButton: React.FC<ThemeToggleButtonProps> = ({
  className = '',
  showLabel = false,
}) => {
  const { theme, toggleTheme } = useVttTheme();
  const isLight = theme === 'theme-light';

  return (
    <button
      type="button"
      id="switch"
      onClick={toggleTheme}
      title="Dark/Light Theme"
      aria-label={isLight ? 'Switch to Dark Theme' : 'Switch to Light Theme'}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-background-nav)] hover:border-[var(--color-accent)] text-[var(--color-link)] hover:text-[var(--color-accent)] transition-colors cursor-pointer ${
        showLabel ? 'px-3 py-2 text-xs font-medium whitespace-nowrap' : 'p-2'
      } ${className}`}
    >
      <Contrast className="w-4 h-4 shrink-0" />
      {showLabel && <span>{isLight ? 'Light' : 'Dark'}</span>}
    </button>
  );
};
