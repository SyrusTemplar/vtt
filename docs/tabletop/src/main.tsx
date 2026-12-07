import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  error: Error | null;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-dvh bg-[var(--color-background-primary)] text-[var(--color-font)] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl bg-[var(--color-surface)] border border-[var(--color-danger-border)] p-6 space-y-3">
            <h1 className="font-display text-lg font-bold text-[var(--color-accent)]">
              Unable to Render Application
            </h1>
            <p className="text-sm text-[var(--color-font-muted)]">
              {this.state.error.message || 'An unexpected runtime error occurred.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-[var(--color-accent)] text-xs font-semibold text-[var(--color-accent-contrast)] cursor-pointer"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
