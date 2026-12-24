import {
  Bookmark,
  Code2,
  Download,
  FileText,
  LogOut,
  Moon,
  Search,
  SquarePen,
  Sun,
  User,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { rpc } from '../lib/rpc';
import { formatCompactNumber } from '../lib/utils';
import { Avatar } from './Avatar';
import type { StorySummary, Topic, UserSession, UserSummary } from '../../shared/types';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface TopHeaderProps {
  user: UserSession | null;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onGoHome: () => void;
  onWrite: () => void;
  onOpenStory: (slug: string) => void;
  onOpenProfile: (handle: string) => void;
  onSelectTopic: (slug: string) => void;
  onOpenLibrary: () => void;
  onOpenStories: () => void;
  onOpenStack: () => void;
  onOpenAuth: (mode: 'signin' | 'signup') => void;
  onLogout: () => void;
}

export function TopHeader({
  user,
  theme,
  onToggleTheme,
  onGoHome,
  onWrite,
  onOpenStory,
  onOpenProfile,
  onSelectTopic,
  onOpenLibrary,
  onOpenStories,
  onOpenStack,
  onOpenAuth,
  onLogout,
}: TopHeaderProps) {
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<{
    stories: StorySummary[];
    users: UserSummary[];
    topics: Topic[];
    latencyMs: number;
  } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchResults(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearchLoading(true);
      try {
        const res = await rpc.call<{
          stories: StorySummary[];
          users: UserSummary[];
          topics: Topic[];
          latencyMs: number;
        }>('stories.search', { query: trimmed });
        setSearchResults(res);
      } catch {
        setSearchResults(null);
      } finally {
        setSearchLoading(false);
      }
    }, 110);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchOpen(false);
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  return (
    <>
      <header className="sticky top-0 z-30 h-[57px] border-b border-[var(--border-hairline)] bg-[var(--bg-app)]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6">
          {/* Left: Wordmark + Search */}
          <div className="flex items-center gap-4 min-w-0 flex-1 max-w-[520px]">
            <button
              onClick={onGoHome}
              className="font-display text-[26px] font-bold tracking-[-0.04em] text-[var(--ink-primary)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              OpenMedium
            </button>

            <div ref={searchRef} className="relative flex-1 max-w-[260px] hidden sm:block">
              <div className="flex items-center gap-2 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-3.5 py-2 focus-within:border-[var(--border-muted)] transition-colors">
                <Search className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
                <input
                  type="search"
                  value={query}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  placeholder="Search"
                  aria-label="Search stories, authors, and topics"
                  className="w-full bg-transparent text-[14px] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:outline-none"
                />
              </div>

              {searchOpen && query.trim().length > 0 && (
                <div className="absolute left-0 top-[calc(100%+8px)] w-[360px] max-w-[90vw] rounded-lg border border-[var(--border-muted)] bg-[var(--bg-elevated)] p-3 shadow-xl animate-fade-up">
                  {searchLoading && !searchResults ? (
                    <p className="px-2 py-4 text-[13px] text-[var(--ink-secondary)]">Searching SQLite index...</p>
                  ) : searchResults &&
                    searchResults.stories.length === 0 &&
                    searchResults.users.length === 0 &&
                    searchResults.topics.length === 0 ? (
                    <p className="px-2 py-4 text-[13px] text-[var(--ink-secondary)]">
                      No matches for &ldquo;{query.trim()}&rdquo;
                    </p>
                  ) : searchResults ? (
                    <div className="max-h-[420px] overflow-y-auto space-y-3">
                      {searchResults.stories.length > 0 && (
                        <div>
                          <div className="flex items-center justify-between px-2 pb-1 text-[11px] font-medium text-[var(--ink-tertiary)]">
                            <span>Stories</span>
                            <span className="font-mono tabular-nums">{searchResults.latencyMs}ms</span>
                          </div>
                          {searchResults.stories.map((s) => (
                            <button
                              key={s.id}
                              onClick={() => {
                                setSearchOpen(false);
                                setQuery('');
                                onOpenStory(s.slug);
                              }}
                              className="flex w-full items-start gap-2.5 rounded-md px-2 py-2 text-left hover:bg-[var(--bg-subtle)] cursor-pointer"
                            >
                              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-tertiary)]" />
                              <div className="min-w-0">
                                <p className="truncate text-[13px] font-medium text-[var(--ink-primary)]">{s.title}</p>
                                <p className="text-[12px] text-[var(--ink-secondary)]">
                                  {s.author.name} · {s.readTimeMin} min read
                                </p>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}

                      {searchResults.users.length > 0 && (
                        <div className="border-t border-[var(--border-hairline)] pt-2">
                          <div className="px-2 pb-1 text-[11px] font-medium text-[var(--ink-tertiary)]">People</div>
                          {searchResults.users.map((u) => (
                            <button
                              key={u.id}
                              onClick={() => {
                                setSearchOpen(false);
                                setQuery('');
                                onOpenProfile(u.handle);
                              }}
                              className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-[var(--bg-subtle)] cursor-pointer"
                            >
                              <Avatar initials={u.initials} color={u.avatarColor} size="sm" />
                              <div className="min-w-0">
                                <p className="truncate text-[13px] font-medium text-[var(--ink-primary)]">{u.name}</p>
                                <p className="text-[12px] text-[var(--ink-secondary)] tabular-nums">
                                  {formatCompactNumber(u.followersCount)} followers
                                </p>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}

                      {searchResults.topics.length > 0 && (
                        <div className="border-t border-[var(--border-hairline)] pt-2">
                          <div className="px-2 pb-1 text-[11px] font-medium text-[var(--ink-tertiary)]">Topics</div>
                          <div className="flex flex-wrap gap-1.5 px-2">
                            {searchResults.topics.map((t) => (
                              <button
                                key={t.slug}
                                onClick={() => {
                                  setSearchOpen(false);
                                  setQuery('');
                                  onSelectTopic(t.slug);
                                }}
                                className="rounded-full bg-[var(--bg-chip)] px-3 py-1 text-[12px] text-[var(--ink-primary)] hover:bg-[var(--bg-chip-hover)] cursor-pointer"
                              >
                                {t.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          </div>

          {/* Right: Actions */}
          <div className="flex items-center gap-2 sm:gap-4 shrink-0">
            <button
              onClick={onWrite}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[14px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SquarePen className="h-[18px] w-[18px]" strokeWidth={1.6} />
              <span>Write</span>
            </button>

            <button
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
            </button>

            {user ? (
              <div ref={menuRef} className="relative">
                <button
                  onClick={() => setMenuOpen((o) => !o)}
                  aria-label="Account menu"
                  className="flex items-center rounded-full ring-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--accent)] cursor-pointer"
                >
                  <Avatar initials={user.initials} color={user.avatarColor} size="md" />
                </button>

                {menuOpen && (
                  <div className="absolute right-0 top-[calc(100%+10px)] w-[240px] rounded-md border border-[var(--border-muted)] bg-[var(--bg-elevated)] py-2 shadow-xl animate-fade-up">
                    <div className="border-b border-[var(--border-hairline)] px-4 pb-3 pt-1">
                      <p className="truncate text-[14px] font-semibold text-[var(--ink-primary)]">{user.name}</p>
                      <p className="truncate text-[12px] text-[var(--ink-secondary)]">@{user.handle}</p>
                    </div>
                    <div className="py-1 text-[14px] text-[var(--ink-secondary)]">
                      <button
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenProfile(user.handle);
                        }}
                        className="flex w-full items-center gap-3 px-4 py-2 hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
                      >
                        <User className="h-4 w-4" /> Profile
                      </button>
                      <button
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenLibrary();
                        }}
                        className="flex w-full items-center gap-3 px-4 py-2 hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
                      >
                        <Bookmark className="h-4 w-4" /> Library
                      </button>
                      <button
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenStories();
                        }}
                        className="flex w-full items-center gap-3 px-4 py-2 hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
                      >
                        <FileText className="h-4 w-4" /> Stories
                      </button>
                      <button
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenStack();
                        }}
                        className="flex w-full items-center gap-3 px-4 py-2 hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
                      >
                        <Code2 className="h-4 w-4" /> Stack &amp; Export
                      </button>
                      {!isInstalled && (isInstallable || isIOS) && (
                        <button
                          onClick={() => {
                            setMenuOpen(false);
                            if (isInstallable) install();
                            else setShowIOSGuide(true);
                          }}
                          className="flex w-full items-center gap-3 px-4 py-2 text-[var(--accent)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                        >
                          <Download className="h-4 w-4" /> Install App
                        </button>
                      )}
                    </div>
                    <div className="border-t border-[var(--border-hairline)] pt-1">
                      <button
                        onClick={() => {
                          setMenuOpen(false);
                          onLogout();
                        }}
                        className="flex w-full items-center gap-3 px-4 py-2 text-[14px] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
                      >
                        <LogOut className="h-4 w-4" /> Sign out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => onOpenAuth('signin')}
                  className="hidden sm:inline-flex text-[14px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] px-2 cursor-pointer whitespace-nowrap"
                >
                  Sign in
                </button>
                <button
                  onClick={() => onOpenAuth('signup')}
                  className="rounded-full bg-[var(--accent)] px-4 py-1.5 text-[13px] font-medium text-white hover:bg-[var(--accent-hover)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Get started
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-[var(--border-muted)] bg-[var(--bg-elevated)] p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-semibold text-[var(--ink-primary)]">Install on iPhone / iPad</h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
              1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
              <br />
              2. Scroll down and tap <strong>Add to Home Screen</strong>.
            </p>
            <button
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full rounded-full bg-[var(--cta-bg)] py-2.5 text-sm font-medium text-[var(--cta-text)] cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
}
