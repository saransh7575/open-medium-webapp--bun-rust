import { ArrowLeft, Bookmark, Highlighter, Lock, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { rpc } from '../lib/rpc';
import { StoryCard } from './StoryCard';
import type { HighlightItem, ReadingList, StorySummary } from '../../shared/types';

interface LibraryViewProps {
  lists: ReadingList[];
  onListsChanged: (next: ReadingList[]) => void;
  onOpenStory: (slug: string) => void;
  onOpenProfile: (handle: string) => void;
  onToggleSave: (storyId: string) => void;
  onToast: (msg: string) => void;
}

export function LibraryView({
  lists,
  onListsChanged,
  onOpenStory,
  onOpenProfile,
  onToggleSave,
  onToast,
}: LibraryViewProps) {
  const [tab, setTab] = useState<'lists' | 'highlights'>('lists');
  const [activeList, setActiveList] = useState<ReadingList | null>(null);
  const [listStories, setListStories] = useState<StorySummary[]>([]);
  const [highlights, setHighlights] = useState<HighlightItem[]>([]);
  const [newListName, setNewListName] = useState('');
  const [newListPrivate, setNewListPrivate] = useState(false);
  const [creatingOpen, setCreatingOpen] = useState(false);

  useEffect(() => {
    if (tab === 'highlights') {
      rpc.call<HighlightItem[]>('highlights.mine').then(setHighlights).catch(() => {});
    }
  }, [tab]);

  const openList = async (list: ReadingList) => {
    setActiveList(list);
    const items = await rpc.call<StorySummary[]>('lists.stories', { listId: list.id });
    setListStories(items);
  };

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    const updated = await rpc.call<ReadingList[]>('lists.create', {
      name: newListName.trim(),
      isPrivate: newListPrivate,
    });
    onListsChanged(updated);
    setNewListName('');
    setCreatingOpen(false);
    onToast('Reading list created');
  };

  const handleDeleteList = async (listId: string) => {
    try {
      const updated = await rpc.call<ReadingList[]>('lists.delete', { id: listId });
      onListsChanged(updated);
      setActiveList(null);
      onToast('List deleted');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to delete list.');
    }
  };

  return (
    <main className="mx-auto max-w-[760px] px-5 py-10 pb-24">
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-display text-[36px] sm:text-[42px] font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
          Your library
        </h1>
        <button
          onClick={() => setCreatingOpen((o) => !o)}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-[13px] font-medium text-white hover:bg-[var(--accent-hover)] cursor-pointer whitespace-nowrap"
        >
          <Plus className="h-4 w-4" /> New list
        </button>
      </div>

      {creatingOpen && (
        <form
          onSubmit={handleCreateList}
          className="mt-6 rounded-md border border-[var(--border-muted)] bg-[var(--bg-subtle)] p-5 space-y-3"
        >
          <input
            type="text"
            autoFocus
            value={newListName}
            onChange={(e) => setNewListName(e.target.value)}
            placeholder="Give your list a name"
            className="w-full rounded border border-[var(--border-muted)] bg-[var(--bg-app)] px-3.5 py-2 text-[14px] text-[var(--ink-primary)] focus:outline-none"
          />
          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-2 text-[13px] text-[var(--ink-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={newListPrivate}
                onChange={(e) => setNewListPrivate(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              Private list
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCreatingOpen(false)}
                className="px-3 py-1.5 text-[13px] text-[var(--ink-secondary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-[var(--cta-bg)] px-4 py-1.5 text-[13px] text-[var(--cta-text)] cursor-pointer"
              >
                Create
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Clean underline tabs */}
      <div className="mt-6 flex items-center gap-7 border-b border-[var(--border-hairline)] text-[14px]">
        <button
          onClick={() => {
            setTab('lists');
            setActiveList(null);
          }}
          className={`pb-3 border-b-2 transition-colors cursor-pointer ${
            tab === 'lists'
              ? 'border-[var(--border-strong)] text-[var(--ink-primary)] font-medium'
              : 'border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          Your lists
        </button>
        <button
          onClick={() => setTab('highlights')}
          className={`pb-3 border-b-2 transition-colors cursor-pointer ${
            tab === 'highlights'
              ? 'border-[var(--border-strong)] text-[var(--ink-primary)] font-medium'
              : 'border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          Highlights &amp; notes
        </button>
      </div>

      {tab === 'lists' && !activeList && (
        <div className="mt-6 space-y-4">
          {lists.map((list) => (
            <div
              key={list.id}
              onClick={() => openList(list)}
              className="flex cursor-pointer items-center justify-between gap-6 rounded-md border border-[var(--border-muted)] bg-[var(--bg-subtle)] p-6 hover:border-[var(--border-strong)]/40 transition-colors"
            >
              <div className="min-w-0">
                <h2 className="text-[20px] font-bold text-[var(--ink-primary)]">{list.name}</h2>
                {list.description && (
                  <p className="mt-1 text-[14px] text-[var(--ink-secondary)] line-clamp-1">{list.description}</p>
                )}
                <p className="mt-4 flex items-center gap-2 text-[13px] text-[var(--ink-secondary)] tabular-nums">
                  <span>
                    {list.storiesCount} {list.storiesCount === 1 ? 'story' : 'stories'}
                  </span>
                  {list.isPrivate && (
                    <>
                      <span>·</span>
                      <Lock className="h-3.5 w-3.5" />
                    </>
                  )}
                </p>
              </div>
              <div className="hidden sm:flex items-center gap-1 shrink-0">
                {list.previewImages.length > 0 ? (
                  list.previewImages.map((src, i) => (
                    <img
                      key={i}
                      src={src}
                      alt=""
                      className="h-20 w-20 rounded-[2px] object-cover"
                    />
                  ))
                ) : (
                  <div className="flex h-20 w-24 items-center justify-center rounded-[2px] bg-[var(--bg-chip)] text-[var(--ink-tertiary)]">
                    <Bookmark className="h-5 w-5" />
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'lists' && activeList && (
        <div className="mt-6">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-4">
            <div>
              <button
                onClick={() => setActiveList(null)}
                className="inline-flex items-center gap-1.5 text-[13px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> All lists
              </button>
              <h2 className="mt-2 text-[24px] font-bold text-[var(--ink-primary)]">{activeList.name}</h2>
            </div>
            {!activeList.isDefault && (
              <button
                onClick={() => handleDeleteList(activeList.id)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-muted)] px-3.5 py-1.5 text-[13px] text-red-600 hover:bg-red-500/10 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </button>
            )}
          </div>
          {listStories.length === 0 ? (
            <p className="py-12 text-center text-[14px] text-[var(--ink-secondary)]">
              No stories saved in this list yet.
            </p>
          ) : (
            listStories.map((s) => (
              <StoryCard
                key={s.id}
                story={s}
                onOpenStory={onOpenStory}
                onOpenProfile={onOpenProfile}
                onToggleSave={onToggleSave}
              />
            ))
          )}
        </div>
      )}

      {tab === 'highlights' && (
        <div className="mt-4 divide-y divide-[var(--border-hairline)]">
          {highlights.length === 0 ? (
            <div className="py-14 text-center text-[14px] text-[var(--ink-secondary)]">
              <Highlighter className="mx-auto mb-3 h-6 w-6 text-[var(--ink-tertiary)]" />
              Select any sentence inside a story to build your personal highlights library.
            </div>
          ) : (
            highlights.map((h) => (
              <div key={h.id} className="py-6">
                <button
                  onClick={() => h.storySlug && onOpenStory(h.storySlug)}
                  className="text-[13px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:underline cursor-pointer"
                >
                  {h.storyTitle}
                </button>
                <p
                  className="mt-2 rounded px-2 py-1.5 font-serif text-[18px] italic text-[var(--ink-primary)]"
                  style={{ backgroundColor: h.note ? 'var(--highlight-note)' : 'var(--highlight-bg)' }}
                >
                  &ldquo;{h.selectedText}&rdquo;
                </p>
                {h.note && <p className="mt-2 text-[14px] text-[var(--ink-primary)]">{h.note}</p>}
              </div>
            ))
          )}
        </div>
      )}
    </main>
  );
}
