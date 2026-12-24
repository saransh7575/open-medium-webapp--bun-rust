import { X } from 'lucide-react';
import { useState } from 'react';
import { rpc } from '../lib/rpc';
import type { ReadingList, UserSession } from '../../shared/types';

interface AuthModalProps {
  initialMode: 'signin' | 'signup';
  onClose: () => void;
  onSuccess: (payload: { token: string; user: UserSession; readingLists: ReadingList[] }) => void;
}

export function AuthModal({ initialMode, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await rpc.call<{ token: string; user: UserSession; readingLists: ReadingList[] }>(
        mode === 'signup' ? 'auth.register' : 'auth.login',
        mode === 'signup' ? { name, email, password } : { email, password }
      );
      onSuccess(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await rpc.call<{ token: string; user: UserSession; readingLists: ReadingList[] }>('auth.demo');
      onSuccess(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login unavailable.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'signup' ? 'Join OpenMedium' : 'Sign in to OpenMedium'}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[460px] rounded-md bg-[var(--bg-elevated)] px-8 py-12 text-center shadow-2xl border border-[var(--border-muted)] animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          aria-label="Close modal"
          className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-chip)] hover:text-[var(--ink-primary)] cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <h2 className="font-display text-[32px] font-medium tracking-[-0.02em] text-[var(--ink-primary)]">
          {mode === 'signup' ? 'Join OpenMedium.' : 'Welcome back.'}
        </h2>
        <p className="mt-2 text-[14px] text-[var(--ink-secondary)]">
          Local SQLite account with salted password hashing.
        </p>

        <button
          type="button"
          disabled={loading}
          onClick={handleDemo}
          className="mt-7 w-full rounded-full border border-[var(--border-strong)] px-5 py-2.5 text-[14px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-chip)] transition-colors disabled:opacity-50 cursor-pointer"
        >
          Continue as Demo Reader
        </button>

        <div className="my-5 flex items-center gap-3 text-[12px] text-[var(--ink-tertiary)]">
          <span className="h-px flex-1 bg-[var(--border-muted)]" />
          <span>or with email</span>
          <span className="h-px flex-1 bg-[var(--border-muted)]" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-left">
          {mode === 'signup' && (
            <div>
              <label className="block text-[12px] font-medium text-[var(--ink-secondary)] mb-1">Full name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="w-full rounded-md border border-[var(--border-muted)] bg-[var(--bg-app)] px-3.5 py-2.5 text-[14px] text-[var(--ink-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>
          )}
          <div>
            <label className="block text-[12px] font-medium text-[var(--ink-secondary)] mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-md border border-[var(--border-muted)] bg-[var(--bg-app)] px-3.5 py-2.5 text-[14px] text-[var(--ink-primary)] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[var(--ink-secondary)] mb-1">Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              className="w-full rounded-md border border-[var(--border-muted)] bg-[var(--bg-app)] px-3.5 py-2.5 text-[14px] text-[var(--ink-primary)] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          {error && <p className="text-[13px] text-red-600 dark:text-red-400">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="mt-2 w-full rounded-full bg-[var(--cta-bg)] py-2.5 text-[14px] font-medium text-[var(--cta-text)] hover:bg-[var(--cta-bg-hover)] transition-colors disabled:opacity-50 cursor-pointer"
          >
            {loading ? 'Please wait...' : mode === 'signup' ? 'Create account' : 'Sign in'}
          </button>
        </form>

        <p className="mt-6 text-[14px] text-[var(--ink-secondary)]">
          {mode === 'signup' ? 'Already have an account?' : 'No account?'}{' '}
          <button
            type="button"
            onClick={() => {
              setError(null);
              setMode(mode === 'signup' ? 'signin' : 'signup');
            }}
            className="font-semibold text-[var(--accent)] hover:underline cursor-pointer"
          >
            {mode === 'signup' ? 'Sign in' : 'Create one'}
          </button>
        </p>
      </div>
    </div>
  );
}
