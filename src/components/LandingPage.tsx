import { Moon, Sun } from 'lucide-react';
import { useState } from 'react';

interface LandingPageProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onStartReading: () => void;
  onOpenAuth: (mode: 'signin' | 'signup') => void;
  onWrite: () => void;
  onOpenStack: () => void;
}

const HERO_IMAGE = '/src/assets/images/hero_medium_editorial_1798113791853.jpg';

export function LandingPage({
  theme,
  onToggleTheme,
  onStartReading,
  onOpenAuth,
  onWrite,
  onOpenStack,
}: LandingPageProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-landing)] text-[var(--ink-primary)] transition-colors duration-200">
      {/* Classic single-row three-zone Medium header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-strong)]/90 bg-[var(--bg-landing)]">
        <div className="mx-auto flex h-[72px] max-w-[1200px] items-center justify-between gap-6 px-5 sm:px-8">
          <button
            onClick={onStartReading}
            className="font-display text-[30px] font-bold tracking-[-0.04em] text-[var(--ink-primary)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
          >
            OpenMedium
          </button>

          <nav className="hidden md:flex items-center gap-7 text-[14px] text-[var(--ink-primary)]">
            <button
              onClick={onStartReading}
              className="hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Our story
            </button>
            <button
              onClick={onOpenStack}
              className="hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Architecture
            </button>
            <button
              onClick={onWrite}
              className="hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Write
            </button>
            <button
              onClick={() => onOpenAuth('signin')}
              className="hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign in
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
            </button>
            <button
              onClick={() => onOpenAuth('signup')}
              className="rounded-full bg-[var(--cta-bg)] px-5 py-2.5 text-[14px] font-medium text-[var(--cta-text)] hover:bg-[var(--cta-bg-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Get started
            </button>
          </div>
        </div>
      </header>

      {/* Iconic split editorial hero */}
      <main className="flex-1 flex items-center">
        <div className="mx-auto w-full max-w-[1200px] px-5 sm:px-8 py-12 lg:py-0">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-center gap-10 lg:gap-6 lg:min-h-[600px]">
            <div className="lg:col-span-7 flex flex-col items-start">
              <h1
                className="font-display font-medium tracking-[-0.03em] text-[var(--ink-primary)] leading-[0.94]"
                style={{ fontSize: 'clamp(3.6rem, 8.2vw, 7.1rem)', textWrap: 'balance' }}
              >
                Human
                <br />
                stories &amp; ideas
              </h1>
              <p className="mt-8 text-[20px] sm:text-[22px] leading-[1.4] text-[var(--ink-primary)] max-w-[460px] font-normal">
                A place to read, write, and deepen your understanding
              </p>
              <div className="mt-10 flex flex-wrap items-center gap-4">
                <button
                  onClick={onStartReading}
                  className="rounded-full bg-[var(--cta-bg)] px-11 py-3 text-[19px] font-medium text-[var(--cta-text)] hover:bg-[var(--cta-bg-hover)] transition-transform active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Start reading
                </button>
                <button
                  onClick={onOpenStack}
                  className="text-[14px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] underline underline-offset-4 cursor-pointer md:hidden"
                >
                  Stack &amp; Export
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 flex justify-center lg:justify-end">
              {!imgFailed ? (
                <div className="relative w-full max-w-[440px] aspect-[3/4] overflow-hidden rounded-sm">
                  <img
                    src={HERO_IMAGE}
                    alt="Minimalist botanical editorial illustration"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className={`h-full w-full object-cover ${
                      theme === 'light' ? 'mix-blend-multiply' : 'rounded-2xl opacity-90'
                    }`}
                  />
                </div>
              ) : (
                <div className="w-full max-w-[420px] aspect-[3/4] rounded-2xl border border-[var(--border-muted)] bg-[var(--bg-subtle)] flex items-center justify-center p-10 text-center">
                  <span className="font-display text-4xl italic text-[var(--ink-secondary)]">
                    Words worth keeping.
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Quiet hairline editorial footer */}
      <footer className="border-t border-[var(--border-strong)]/90 bg-[var(--bg-landing)]">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-center gap-x-6 gap-y-2 px-5 py-6 text-[13px] text-[var(--ink-secondary)]">
          <button onClick={onStartReading} className="hover:text-[var(--ink-primary)] cursor-pointer">
            Explore
          </button>
          <button onClick={onWrite} className="hover:text-[var(--ink-primary)] cursor-pointer">
            Write
          </button>
          <button onClick={onOpenStack} className="hover:text-[var(--ink-primary)] cursor-pointer">
            Rust &amp; Compose Export
          </button>
          <button onClick={() => onOpenAuth('signin')} className="hover:text-[var(--ink-primary)] cursor-pointer">
            Sign in
          </button>
          <span className="text-[var(--ink-tertiary)]">SQLite WAL · Binary WebSocket RPC · Bun</span>
        </div>
      </footer>
    </div>
  );
}
