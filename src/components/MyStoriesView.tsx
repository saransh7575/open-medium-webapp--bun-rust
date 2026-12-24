import { Pencil, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { rpc } from '../lib/rpc';
import { formatCompactNumber, formatStoryDate } from '../lib/utils';
import type { StorySummary } from '../../shared/types';

interface MyStoriesViewProps {
  onNewStory: () => void;
  onEditSlug: (slug: string) => void;
  onOpenStory: (slug: string) => void;
  onToast: (msg: string) => void;
}

export function MyStoriesView({ onNewStory, onEditSlug, onOpenStory, onToast }: MyStoriesViewProps) {
  const [stories, setStories] = useState<StorySummary[]>([]);
  const [tab, setTab] = useState<'draft' | 'published'>('draft');
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    rpc
      .call<StorySummary[]>('stories.mine')
      .then((res) => {
        setStories(res);
        if (res.filter((s) => s.status === 'draft').length === 0 && res.some((s) => s.status === 'published')) {
          setTab('published');
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleDelete = async (id: string) => {
    await rpc.call('stories.delete', { id });
    setStories((prev) => prev.filter((s) => s.id !== id));
    onToast('Story deleted from SQLite');
  };

  const filtered = stories.filter((s) => s.status === tab);

  return (
    <main className="mx-auto max-w-[760px] px-5 py-10 pb-24">
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-display text-[36px] sm:text-[42px] font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
          Your stories
        </h1>
        <button
          onClick={onNewStory}
          className="rounded-full bg-[var(--accent)] px-4 py-2 text-[13px] font-medium text-white hover:bg-[var(--accent-hover)] cursor-pointer whitespace-nowrap"
        >
          Write a story
        </button>
      </div>

      <div className="mt-6 flex items-center gap-7 border-b border-[var(--border-hairline)] text-[14px]">
        <button
          onClick={() => setTab('draft')}
          className={`pb-3 border-b-2 tabular-nums cursor-pointer ${
            tab === 'draft'
              ? 'border-[var(--border-strong)] text-[var(--ink-primary)] font-medium'
              : 'border-transparent text-[var(--ink-secondary)]'
          }`}
        >
          Drafts ({stories.filter((s) => s.status === 'draft').length})
        </button>
        <button
          onClick={() => setTab('published')}
          className={`pb-3 border-b-2 tabular-nums cursor-pointer ${
            tab === 'published'
              ? 'border-[var(--border-strong)] text-[var(--ink-primary)] font-medium'
              : 'border-transparent text-[var(--ink-secondary)]'
          }`}
        >
          Published ({stories.filter((s) => s.status === 'published').length})
        </button>
      </div>

      <div className="divide-y divide-[var(--border-hairline)]">
        {loading ? (
          <p className="py-12 text-center text-[14px] text-[var(--ink-secondary)]">Loading stories...</p>
        ) : filtered.length === 0 ? (
          <p className="py-14 text-center text-[14px] text-[var(--ink-secondary)]">
            {tab === 'draft' ? 'You have no saved drafts.' : 'You have not published any stories yet.'}
          </p>
        ) : (
          filtered.map((s) => (
            <div key={s.id} className="flex items-start justify-between gap-4 py-6">
              <div className="min-w-0">
                <button
                  onClick={() => (s.status === 'published' ? onOpenStory(s.slug) : onEditSlug(s.slug))}
                  className="text-left text-[18px] font-bold text-[var(--ink-primary)] hover:underline cursor-pointer"
                >
                  {s.title}
                </button>
                {s.subtitle && (
                  <p className="mt-1 line-clamp-1 text-[14px] text-[var(--ink-secondary)]">{s.subtitle}</p>
                )}
                <p className="mt-2 text-[12px] text-[var(--ink-tertiary)] tabular-nums">
                  {s.status === 'published'
                    ? `Published ${formatStoryDate(s.publishedAt)} · ${formatCompactNumber(s.clapsCount)} claps · ${s.responsesCount} responses`
                    : `Updated ${formatStoryDate(s.updatedAt)} · ${s.wordCount} words`}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => onEditSlug(s.slug)}
                  aria-label="Edit story"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  onClick={() => handleDelete(s.id)}
                  aria-label="Delete story"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-red-500/10 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </main>
  );
}
