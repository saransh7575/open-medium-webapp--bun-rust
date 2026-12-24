import { Bookmark, Home, Search, SquarePen, User, WifiOff } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { AuthModal } from './components/AuthModal';
import { ArticleReader } from './components/ArticleReader';
import { LandingPage } from './components/LandingPage';
import { RightSidebar } from './components/RightSidebar';
import { SaveListPopover } from './components/SaveListPopover';
import { StoryCard } from './components/StoryCard';
import { TopHeader } from './components/TopHeader';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { rpc } from './lib/rpc';
import type {
  BootstrapPayload,
  FeedResponse,
  ReadingList,
  StoryDetail,
  StorySummary,
  Topic,
  UserSession,
  UserSummary,
} from '../shared/types';

// Lazy-load secondary views so landing & feed bundles stay minimal and instant
const EditorStudio = lazy(() => import('./components/EditorStudio').then((m) => ({ default: m.EditorStudio })));
const LibraryView = lazy(() => import('./components/LibraryView').then((m) => ({ default: m.LibraryView })));
const MyStoriesView = lazy(() => import('./components/MyStoriesView').then((m) => ({ default: m.MyStoriesView })));
const ProfileView = lazy(() => import('./components/ProfileView').then((m) => ({ default: m.ProfileView })));
const StackExportView = lazy(() =>
  import('./components/StackExportView').then((m) => ({ default: m.StackExportView }))
);

type ViewState =
  | { name: 'landing' }
  | { name: 'feed' }
  | { name: 'story'; slug: string }
  | { name: 'editor'; story: StoryDetail | null }
  | { name: 'library' }
  | { name: 'my-stories' }
  | { name: 'profile'; handle: string }
  | { name: 'stack' };

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [view, setView] = useState<ViewState>({ name: 'landing' });
  const [user, setUser] = useState<UserSession | null>(null);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [staffPicks, setStaffPicks] = useState<StorySummary[]>([]);
  const [whoToFollow, setWhoToFollow] = useState<UserSummary[]>([]);
  const [readingLists, setReadingLists] = useState<ReadingList[]>([]);
  const [feedItems, setFeedItems] = useState<StorySummary[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [feedTab, setFeedTab] = useState<'for-you' | 'following'>('for-you');
  const [activeTopic, setActiveTopic] = useState('');
  const [feedLoading, setFeedLoading] = useState(false);
  const [activeStory, setActiveStory] = useState<StoryDetail | null>(null);
  const [engineStats, setEngineStats] = useState<BootstrapPayload['engineStats'] | null>(null);
  const [authModal, setAuthModal] = useState<'signin' | 'signup' | null>(null);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [saveModalStoryId, setSaveModalStoryId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [mobileQuery, setMobileQuery] = useState('');
  const isOnline = useOnlineStatus();

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2400);
  }, []);

  // Sync Tailwind v4 dark class & browser theme-color
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#121212' : view.name === 'landing' ? '#F7F4ED' : '#FFFFFF');
    }
  }, [theme, view.name]);

  const bootstrap = useCallback(async () => {
    try {
      const data = await rpc.call<BootstrapPayload>('app.bootstrap');
      setUser(data.user);
      setTopics(data.topics);
      setStaffPicks(data.staffPicks);
      setWhoToFollow(data.whoToFollow);
      setReadingLists(data.readingLists);
      setFeedItems(data.feed.items);
      setNextCursor(data.feed.nextCursor);
      setEngineStats(data.engineStats);
    } catch {
      // Initial retry handled gracefully
    }
  }, []);

  useEffect(() => {
    rpc.connect();
    bootstrap();

    const unsub = rpc.onEvent((evt) => {
      if (evt.event === 'clap_updated') {
        const { storyId, clapsCount } = evt.payload as { storyId: string; clapsCount: number };
        setFeedItems((prev) => prev.map((s) => (s.id === storyId ? { ...s, clapsCount } : s)));
      }
      if (evt.event === 'response_added') {
        const { storyId, responsesCount } = evt.payload as { storyId: string; responsesCount: number };
        setFeedItems((prev) => prev.map((s) => (s.id === storyId ? { ...s, responsesCount } : s)));
      }
      if (evt.event === 'story_published') {
        const incoming = evt.payload.story as StorySummary;
        setFeedItems((prev) => (prev.some((s) => s.id === incoming.id) ? prev : [incoming, ...prev]));
      }
      if (evt.event === 'follow_updated') {
        const { targetId, followersCount } = evt.payload as { targetId: string; followersCount: number };
        setWhoToFollow((prev) => prev.map((u) => (u.id === targetId ? { ...u, followersCount } : u)));
      }
    });

    return () => {
      unsub();
    };
  }, [bootstrap]);

  const loadFeed = useCallback(async (tab: 'for-you' | 'following', topic: string, cursor?: string | null) => {
    setFeedLoading(true);
    try {
      const res = await rpc.call<FeedResponse>('stories.feed', {
        tab,
        topic,
        cursor: cursor ?? null,
        limit: 12,
      });
      setFeedItems((prev) => (cursor ? [...prev, ...res.items] : res.items));
      setNextCursor(res.nextCursor);
    } finally {
      setFeedLoading(false);
    }
  }, []);

  const toggleTheme = async () => {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    if (user) {
      rpc.call('users.updateProfile', { theme: next }).catch(() => {});
    }
  };

  const requireAuthThen = (fn: () => void) => {
    if (user) {
      fn();
    } else {
      setPendingAction(() => fn);
      setAuthModal('signin');
    }
  };

  const openStory = async (slug: string) => {
    // Serve instantaneously from local hot cache if available, then revalidate silently
    const cached = rpc.storyCache.get(slug);
    if (cached) {
      setActiveStory(cached);
      setView({ name: 'story', slug });
    }
    try {
      const detail = await rpc.call<StoryDetail>('stories.get', { slug });
      rpc.storyCache.set(detail.slug, detail);
      setActiveStory(detail);
      setView({ name: 'story', slug: detail.slug });
    } catch (err) {
      if (!cached) {
        showToast(err instanceof Error ? err.message : 'Unable to open story.');
      }
    }
  };

  const openEditorBySlug = async (slug: string) => {
    try {
      const detail = await rpc.call<StoryDetail>('stories.get', { slug });
      setView({ name: 'editor', story: detail });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load draft.');
    }
  };

  const handleToggleFollow = async (targetUserId: string) => {
    requireAuthThen(async () => {
      // Optimistic instant flip
      setWhoToFollow((prev) =>
        prev.map((u) => (u.id === targetUserId ? { ...u, isFollowing: !u.isFollowing } : u))
      );
      setActiveStory((prev) =>
        prev && prev.author.id === targetUserId
          ? { ...prev, author: { ...prev.author, isFollowing: !prev.author.isFollowing } }
          : prev
      );
      try {
        const res = await rpc.call<{ targetId: string; isFollowing: boolean; followersCount: number }>(
          'follows.toggleUser',
          { userId: targetUserId }
        );
        setWhoToFollow((prev) =>
          prev.map((u) =>
            u.id === res.targetId ? { ...u, isFollowing: res.isFollowing, followersCount: res.followersCount } : u
          )
        );
        setActiveStory((prev) =>
          prev && prev.author.id === res.targetId
            ? {
                ...prev,
                author: { ...prev.author, isFollowing: res.isFollowing, followersCount: res.followersCount },
              }
            : prev
        );
        showToast(res.isFollowing ? 'Following author' : 'Unfollowed author');
      } catch {
        bootstrap();
      }
    });
  };

  const handleToggleSave = (storyId: string) => {
    requireAuthThen(() => {
      setSaveModalStoryId(storyId);
    });
  };

  const handleToggleListItem = async (listId: string, storyId: string) => {
    const res = await rpc.call<{ lists: ReadingList[]; isSaved: boolean; savedListIds: string[] }>(
      'lists.toggleItem',
      { listId, storyId }
    );
    setReadingLists(res.lists);
    setFeedItems((prev) => prev.map((s) => (s.id === storyId ? { ...s, isSaved: res.isSaved } : s)));
    setActiveStory((prev) =>
      prev && prev.id === storyId ? { ...prev, isSaved: res.isSaved, savedListIds: res.savedListIds } : prev
    );
    showToast(res.isSaved ? 'Saved to reading list' : 'Removed from list');
  };

  const handleCreateList = async (name: string, isPrivate: boolean) => {
    const lists = await rpc.call<ReadingList[]>('lists.create', { name, isPrivate });
    setReadingLists(lists);
    showToast(`Created "${name}"`);
  };

  const handleDeleteStory = async (storyId: string) => {
    await rpc.call('stories.delete', { id: storyId });
    setFeedItems((prev) => prev.filter((s) => s.id !== storyId));
    setActiveStory(null);
    setView({ name: 'feed' });
    showToast('Story deleted');
  };

  const handleAuthSuccess = async (payload: {
    token: string;
    user: UserSession;
    readingLists: ReadingList[];
  }) => {
    rpc.setToken(payload.token);
    setUser(payload.user);
    setTheme(payload.user.theme);
    setReadingLists(payload.readingLists);
    setAuthModal(null);
    await bootstrap();
    if (pendingAction) {
      const fn = pendingAction;
      setPendingAction(null);
      fn();
    } else if (view.name === 'landing') {
      setView({ name: 'feed' });
    }
    showToast(`Welcome, ${payload.user.name.split(' ')[0]}`);
  };

  const handleLogout = async () => {
    await rpc.call('auth.logout').catch(() => {});
    rpc.setToken(null);
    setUser(null);
    setReadingLists([]);
    setView({ name: 'landing' });
    showToast('Signed out');
  };

  const handleSelectTopic = (slug: string) => {
    setActiveTopic(slug);
    setFeedTab('for-you');
    setView({ name: 'feed' });
    loadFeed('for-you', slug, null);
  };

  const handleSwitchTab = (next: 'for-you' | 'following') => {
    if (next === 'following' && !user) {
      requireAuthThen(() => {
        setFeedTab('following');
        setActiveTopic('');
        loadFeed('following', '', null);
      });
      return;
    }
    setFeedTab(next);
    setActiveTopic('');
    loadFeed(next, '', null);
  };

  const runMobileSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mobileQuery.trim()) return;
    const res = await rpc.call<{ stories: StorySummary[] }>('stories.search', { query: mobileQuery.trim() });
    setFeedItems(res.stories);
    setNextCursor(null);
    setActiveTopic('');
    setMobileSearchOpen(false);
    setView({ name: 'feed' });
  };

  const showMobileNav = view.name !== 'landing' && view.name !== 'editor';

  return (
    <div className="min-h-screen bg-[var(--bg-app)] text-[var(--ink-primary)] transition-colors duration-200">
      {view.name === 'landing' ? (
        <LandingPage
          theme={theme}
          onToggleTheme={toggleTheme}
          onStartReading={() => setView({ name: 'feed' })}
          onOpenAuth={(mode) => setAuthModal(mode)}
          onWrite={() => requireAuthThen(() => setView({ name: 'editor', story: null }))}
          onOpenStack={() => setView({ name: 'stack' })}
        />
      ) : view.name === 'editor' ? (
        <Suspense
          fallback={<div className="p-12 text-center text-[14px] text-[var(--ink-secondary)]">Opening editor...</div>}
        >
          <EditorStudio
            initialStory={view.story}
            topics={topics}
            onCancel={() => setView({ name: 'feed' })}
            onPublished={(saved) => {
              setActiveStory(saved);
              setFeedItems((prev) => [saved, ...prev.filter((s) => s.id !== saved.id)]);
              setView({ name: 'story', slug: saved.slug });
              showToast('Published to SQLite');
            }}
            onToast={showToast}
          />
        </Suspense>
      ) : (
        <>
          <TopHeader
            user={user}
            theme={theme}
            onToggleTheme={toggleTheme}
            onGoHome={() => {
              setActiveTopic('');
              setFeedTab('for-you');
              setView({ name: 'feed' });
              loadFeed('for-you', '', null);
            }}
            onWrite={() => requireAuthThen(() => setView({ name: 'editor', story: null }))}
            onOpenStory={openStory}
            onOpenProfile={(handle) => setView({ name: 'profile', handle })}
            onSelectTopic={handleSelectTopic}
            onOpenLibrary={() => requireAuthThen(() => setView({ name: 'library' }))}
            onOpenStories={() => requireAuthThen(() => setView({ name: 'my-stories' }))}
            onOpenStack={() => setView({ name: 'stack' })}
            onOpenAuth={(mode) => setAuthModal(mode)}
            onLogout={handleLogout}
          />

          {view.name === 'feed' && (
            <div className="mx-auto flex max-w-[1280px] justify-center gap-10 px-4 sm:px-6 pb-20">
              <main className="w-full max-w-[728px] min-w-0 pt-5">
                {/* Horizontal sticky-free tab & topic bar */}
                <div className="flex items-center gap-6 overflow-x-auto no-scrollbar border-b border-[var(--border-hairline)] pb-0 text-[14px]">
                  <button
                    onClick={() => handleSwitchTab('for-you')}
                    className={`pb-3.5 border-b whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      feedTab === 'for-you' && !activeTopic
                        ? 'border-[var(--border-strong)] text-[var(--ink-primary)] font-medium'
                        : 'border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    For you
                  </button>
                  <button
                    onClick={() => handleSwitchTab('following')}
                    className={`pb-3.5 border-b whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      feedTab === 'following'
                        ? 'border-[var(--border-strong)] text-[var(--ink-primary)] font-medium'
                        : 'border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    Following
                  </button>
                  {topics.slice(0, 6).map((t) => (
                    <button
                      key={t.slug}
                      onClick={() => handleSelectTopic(activeTopic === t.slug ? '' : t.slug)}
                      className={`pb-3.5 border-b whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        activeTopic === t.slug
                          ? 'border-[var(--border-strong)] text-[var(--ink-primary)] font-medium'
                          : 'border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {t.name}
                    </button>
                  ))}
                </div>

                {/* Feed stories */}
                <div>
                  {feedLoading && feedItems.length === 0 ? (
                    <div className="space-y-8 py-8">
                      {[0, 1, 2].map((i) => (
                        <div key={i} className="animate-pulse space-y-3 border-b border-[var(--border-hairline)] pb-7">
                          <div className="h-3.5 w-36 rounded bg-[var(--bg-chip)]" />
                          <div className="h-6 w-4/5 rounded bg-[var(--bg-chip)]" />
                          <div className="h-4 w-3/5 rounded bg-[var(--bg-chip)]" />
                        </div>
                      ))}
                    </div>
                  ) : feedItems.length === 0 ? (
                    <div className="py-16 text-center">
                      <p className="text-[16px] font-medium text-[var(--ink-primary)]">No stories found here yet.</p>
                      <button
                        onClick={() => handleSwitchTab('for-you')}
                        className="mt-4 rounded-full bg-[var(--cta-bg)] px-5 py-2 text-[13px] text-[var(--cta-text)] cursor-pointer"
                      >
                        Browse all stories
                      </button>
                    </div>
                  ) : (
                    <>
                      {feedItems.map((story) => (
                        <StoryCard
                          key={story.id}
                          story={story}
                          onOpenStory={openStory}
                          onOpenProfile={(handle) => setView({ name: 'profile', handle })}
                          onToggleSave={handleToggleSave}
                        />
                      ))}

                      {nextCursor && (
                        <div className="py-8 text-center">
                          <button
                            disabled={feedLoading}
                            onClick={() => loadFeed(feedTab, activeTopic, nextCursor)}
                            className="rounded-full border border-[var(--border-muted)] px-6 py-2 text-[14px] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                          >
                            {feedLoading ? 'Loading...' : 'Show more stories'}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </main>

              <RightSidebar
                staffPicks={staffPicks}
                topics={topics}
                whoToFollow={whoToFollow}
                activeTopic={activeTopic}
                onOpenStory={openStory}
                onOpenProfile={(handle) => setView({ name: 'profile', handle })}
                onSelectTopic={handleSelectTopic}
                onToggleFollow={handleToggleFollow}
                onOpenStack={() => setView({ name: 'stack' })}
              />
            </div>
          )}

          {view.name === 'story' && activeStory && (
            <ArticleReader
              story={activeStory}
              user={user}
              onBack={() => setView({ name: 'feed' })}
              onOpenProfile={(handle) => setView({ name: 'profile', handle })}
              onEditStory={(story) => setView({ name: 'editor', story })}
              onDeleteStory={handleDeleteStory}
              onToggleSave={handleToggleSave}
              onToggleFollow={handleToggleFollow}
              onRequireAuth={() => setAuthModal('signin')}
              onStoryMutated={(next) => {
                setActiveStory(next);
                rpc.storyCache.set(next.slug, next);
                setFeedItems((prev) =>
                  prev.map((s) =>
                    s.id === next.id
                      ? {
                          ...s,
                          clapsCount: next.clapsCount,
                          responsesCount: next.responsesCount,
                          myClaps: next.myClaps,
                          isSaved: next.isSaved,
                        }
                      : s
                  )
                );
              }}
              onToast={showToast}
            />
          )}

          <Suspense
            fallback={<div className="p-12 text-center text-[14px] text-[var(--ink-secondary)]">Loading...</div>}
          >
            {view.name === 'library' && (
              <LibraryView
                lists={readingLists}
                onListsChanged={setReadingLists}
                onOpenStory={openStory}
                onOpenProfile={(handle) => setView({ name: 'profile', handle })}
                onToggleSave={handleToggleSave}
                onToast={showToast}
              />
            )}

            {view.name === 'my-stories' && (
              <MyStoriesView
                onNewStory={() => setView({ name: 'editor', story: null })}
                onEditSlug={openEditorBySlug}
                onOpenStory={openStory}
                onToast={showToast}
              />
            )}

            {view.name === 'profile' && (
              <ProfileView
                handle={view.handle}
                currentUser={user}
                onBack={() => setView({ name: 'feed' })}
                onOpenStory={openStory}
                onToggleSave={handleToggleSave}
                onToggleFollow={handleToggleFollow}
                onProfileUpdated={(updated) => setUser(updated)}
                onToast={showToast}
              />
            )}

            {view.name === 'stack' && (
              <StackExportView
                engineStats={engineStats}
                onBack={() => setView(user ? { name: 'feed' } : { name: 'landing' })}
                onToast={showToast}
              />
            )}
          </Suspense>

          {/* Compact thumb-zone mobile bottom navigation (total sticky height <= 15% of viewport) */}
          {showMobileNav && (
            <nav
              aria-label="Mobile navigation"
              className="fixed bottom-0 left-0 right-0 z-30 grid h-[56px] grid-cols-5 items-center border-t border-[var(--border-hairline)] bg-[var(--bg-app)]/95 backdrop-blur-md md:hidden"
            >
              <button
                onClick={() => setView({ name: 'feed' })}
                className={`flex h-full flex-col items-center justify-center gap-0.5 text-[10px] cursor-pointer ${
                  view.name === 'feed' ? 'text-[var(--ink-primary)] font-semibold' : 'text-[var(--ink-secondary)]'
                }`}
              >
                <Home className="h-5 w-5" strokeWidth={1.7} />
                <span>Home</span>
              </button>
              <button
                onClick={() => setMobileSearchOpen(true)}
                className="flex h-full flex-col items-center justify-center gap-0.5 text-[10px] text-[var(--ink-secondary)] cursor-pointer"
              >
                <Search className="h-5 w-5" strokeWidth={1.7} />
                <span>Search</span>
              </button>
              <button
                onClick={() => requireAuthThen(() => setView({ name: 'editor', story: null }))}
                className="flex h-full flex-col items-center justify-center gap-0.5 text-[10px] text-[var(--accent)] cursor-pointer"
              >
                <SquarePen className="h-5 w-5" strokeWidth={1.8} />
                <span>Write</span>
              </button>
              <button
                onClick={() => requireAuthThen(() => setView({ name: 'library' }))}
                className={`flex h-full flex-col items-center justify-center gap-0.5 text-[10px] cursor-pointer ${
                  view.name === 'library' ? 'text-[var(--ink-primary)] font-semibold' : 'text-[var(--ink-secondary)]'
                }`}
              >
                <Bookmark className="h-5 w-5" strokeWidth={1.7} />
                <span>Library</span>
              </button>
              <button
                onClick={() =>
                  requireAuthThen(() => {
                    if (user) setView({ name: 'profile', handle: user.handle });
                  })
                }
                className={`flex h-full flex-col items-center justify-center gap-0.5 text-[10px] cursor-pointer ${
                  view.name === 'profile' ? 'text-[var(--ink-primary)] font-semibold' : 'text-[var(--ink-secondary)]'
                }`}
              >
                <User className="h-5 w-5" strokeWidth={1.7} />
                <span>Profile</span>
              </button>
            </nav>
          )}
        </>
      )}

      {/* Mobile search overlay */}
      {mobileSearchOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 p-4 pt-16"
          onClick={() => setMobileSearchOpen(false)}
        >
          <form
            onSubmit={runMobileSearch}
            className="mx-auto max-w-md rounded-xl border border-[var(--border-muted)] bg-[var(--bg-elevated)] p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <input
              type="search"
              autoFocus
              value={mobileQuery}
              onChange={(e) => setMobileQuery(e.target.value)}
              placeholder="Search stories, authors, topics..."
              className="w-full rounded-full border border-[var(--border-muted)] bg-[var(--bg-app)] px-4 py-2.5 text-[15px] text-[var(--ink-primary)] focus:outline-none"
            />
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMobileSearchOpen(false)}
                className="px-3 py-1.5 text-[13px] text-[var(--ink-secondary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-[var(--cta-bg)] px-4 py-1.5 text-[13px] font-medium text-[var(--cta-text)]"
              >
                Search
              </button>
            </div>
          </form>
        </div>
      )}

      {authModal && (
        <AuthModal
          initialMode={authModal}
          onClose={() => {
            setAuthModal(null);
            setPendingAction(null);
          }}
          onSuccess={handleAuthSuccess}
        />
      )}

      {saveModalStoryId && (
        <SaveListPopover
          storyId={saveModalStoryId}
          lists={readingLists}
          onClose={() => setSaveModalStoryId(null)}
          onToggleList={handleToggleListItem}
          onCreateList={handleCreateList}
        />
      )}

      {!isOnline && (
        <div className="fixed bottom-16 left-4 z-50 flex items-center gap-2 rounded-full bg-[var(--cta-bg)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--cta-text)] shadow-lg">
          <WifiOff className="h-3.5 w-3.5" /> Offline — reading cached stories
        </div>
      )}

      {toast && (
        <div className="fixed bottom-16 md:bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[var(--popover-bg)] px-5 py-2 text-[13px] font-medium text-[var(--popover-text)] shadow-lg animate-fade-up whitespace-nowrap">
          {toast}
        </div>
      )}
    </div>
  );
}
