import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Copy,
  Hand,
  Highlighter,
  Lock,
  MessageCircle,
  MessageSquarePlus,
  Pencil,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { rpc } from '../lib/rpc';
import { formatCompactNumber, formatStoryDate } from '../lib/utils';
import { Avatar } from './Avatar';
import { ResponsesDrawer } from './ResponsesDrawer';
import type { HighlightItem, StoryBlock, StoryDetail, UserSession } from '../../shared/types';

interface ArticleReaderProps {
  story: StoryDetail;
  user: UserSession | null;
  onBack: () => void;
  onOpenProfile: (handle: string) => void;
  onEditStory: (story: StoryDetail) => void;
  onDeleteStory: (storyId: string) => void;
  onToggleSave: (storyId: string) => void;
  onToggleFollow: (userId: string) => void;
  onRequireAuth: () => void;
  onStoryMutated: (next: StoryDetail) => void;
  onToast: (msg: string) => void;
}

interface SelectionMenu {
  blockIndex: number;
  startOffset: number;
  endOffset: number;
  selectedText: string;
  x: number;
  y: number;
}

function renderTextWithHighlights(
  text: string,
  highlights: HighlightItem[],
  onSelectHighlight: (h: HighlightItem) => void
) {
  if (!highlights.length) return text;

  const sorted = [...highlights]
    .map((h) => ({
      h,
      start: Math.max(0, Math.min(h.startOffset, text.length)),
      end: Math.max(0, Math.min(h.endOffset, text.length)),
    }))
    .filter((item) => item.end > item.start)
    .sort((a, b) => a.start - b.start);

  if (sorted.length === 0) return text;

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  for (const item of sorted) {
    if (item.start < cursor) continue;
    if (item.start > cursor) {
      nodes.push(text.slice(cursor, item.start));
    }
    const slice = text.slice(item.start, item.end);
    nodes.push(
      <mark
        key={item.h.id}
        onClick={(e) => {
          e.stopPropagation();
          onSelectHighlight(item.h);
        }}
        className="cursor-pointer rounded-[2px] px-0.5 text-inherit transition-colors"
        style={{
          backgroundColor: item.h.note ? 'var(--highlight-note)' : 'var(--highlight-bg)',
        }}
        title={item.h.note ? `Note: ${item.h.note}` : `Highlighted by ${item.h.author.name}`}
      >
        {slice}
      </mark>
    );
    cursor = item.end;
  }
  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }
  return nodes;
}

export function ArticleReader({
  story,
  user,
  onBack,
  onOpenProfile,
  onEditStory,
  onDeleteStory,
  onToggleSave,
  onToggleFollow,
  onRequireAuth,
  onStoryMutated,
  onToast,
}: ArticleReaderProps) {
  const [progress, setProgress] = useState(0);
  const [responsesOpen, setResponsesOpen] = useState(false);
  const [clapBurst, setClapBurst] = useState<number | null>(null);
  const [selectionMenu, setSelectionMenu] = useState<SelectionMenu | null>(null);
  const [noteComposerOpen, setNoteComposerOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [notePrivate, setNotePrivate] = useState(true);
  const [activeHighlight, setActiveHighlight] = useState<HighlightItem | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const articleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    const onScroll = () => {
      const total = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(total > 0 ? Math.min(100, (window.scrollY / total) * 100) : 0);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [story.id]);

  // Listen to live binary WebSocket updates for this story
  useEffect(() => {
    const unsub = rpc.onEvent((evt) => {
      if (evt.event === 'clap_updated' && evt.payload.storyId === story.id) {
        onStoryMutated({ ...story, clapsCount: Number(evt.payload.clapsCount) });
      }
      if (evt.event === 'highlight_updated' && evt.payload.storyId === story.id) {
        if (evt.payload.action === 'create') {
          const incoming = evt.payload.highlight as HighlightItem;
          if (!story.highlights.some((h) => h.id === incoming.id)) {
            onStoryMutated({ ...story, highlights: [...story.highlights, incoming] });
          }
        } else if (evt.payload.action === 'delete') {
          onStoryMutated({
            ...story,
            highlights: story.highlights.filter((h) => h.id !== evt.payload.id),
          });
        }
      }
    });
    return unsub;
  }, [story, onStoryMutated]);

  const highlightsByBlock = useMemo(() => {
    const map = new Map<number, HighlightItem[]>();
    for (const h of story.highlights) {
      const arr = map.get(h.blockIndex) ?? [];
      arr.push(h);
      map.set(h.blockIndex, arr);
    }
    return map;
  }, [story.highlights]);

  const handleClap = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (story.myClaps >= 50) {
      onToast('You gave the maximum 50 claps!');
      return;
    }
    const nextMy = story.myClaps + 1;
    const nextTotal = story.clapsCount + 1;
    setClapBurst(Date.now());
    onStoryMutated({ ...story, myClaps: nextMy, clapsCount: nextTotal });
    try {
      const res = await rpc.call<{ myClaps: number; clapsCount: number }>('claps.add', {
        storyId: story.id,
        delta: 1,
      });
      onStoryMutated({ ...story, myClaps: res.myClaps, clapsCount: res.clapsCount });
    } catch {
      onStoryMutated(story);
    }
  };

  const handleTextMouseUp = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      if (!noteComposerOpen) setSelectionMenu(null);
      return;
    }
    const selectedText = sel.toString().trim();
    if (selectedText.length < 3 || selectedText.length > 500) return;
    const range = sel.getRangeAt(0);
    const startNode = range.startContainer;
    const blockEl = (startNode.nodeType === 1 ? (startNode as Element) : startNode.parentElement)?.closest(
      '[data-block-index]'
    );
    if (!blockEl) return;
    const blockIndex = Number(blockEl.getAttribute('data-block-index'));
    const blockText = story.blocks[blockIndex]?.text ?? '';
    const startOffset = blockText.indexOf(selectedText);
    if (startOffset === -1) return;
    const rect = range.getBoundingClientRect();
    setActiveHighlight(null);
    setNoteComposerOpen(false);
    setSelectionMenu({
      blockIndex,
      startOffset,
      endOffset: startOffset + selectedText.length,
      selectedText,
      x: Math.min(window.innerWidth - 130, Math.max(130, rect.left + rect.width / 2)),
      y: Math.max(72, rect.top - 12),
    });
  };

  const saveHighlight = async (withNote: string, isPriv: boolean) => {
    if (!selectionMenu) return;
    if (!user) {
      onRequireAuth();
      return;
    }
    try {
      const created = await rpc.call<HighlightItem>('highlights.create', {
        storyId: story.id,
        blockIndex: selectionMenu.blockIndex,
        startOffset: selectionMenu.startOffset,
        endOffset: selectionMenu.endOffset,
        selectedText: selectionMenu.selectedText,
        note: withNote,
        isPrivate: isPriv,
      });
      onStoryMutated({ ...story, highlights: [...story.highlights, created] });
      setSelectionMenu(null);
      setNoteComposerOpen(false);
      setNoteDraft('');
      window.getSelection()?.removeAllRanges();
      onToast(withNote ? 'Highlight & note saved to SQLite' : 'Passage highlighted');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save highlight.');
    }
  };

  const handleDeleteHighlight = async (id: string) => {
    try {
      await rpc.call('highlights.delete', { id });
      onStoryMutated({ ...story, highlights: story.highlights.filter((h) => h.id !== id) });
      setActiveHighlight(null);
      onToast('Highlight removed');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to remove highlight.');
    }
  };

  const renderBlock = (block: StoryBlock, idx: number) => {
    const blockHighlights = highlightsByBlock.get(idx) ?? [];
    switch (block.type) {
      case 'heading':
        return (
          <h2
            key={block.id}
            data-block-index={idx}
            className="mt-10 mb-3 text-[26px] sm:text-[28px] font-bold leading-[1.25] tracking-[-0.02em] text-[var(--ink-primary)]"
          >
            {renderTextWithHighlights(block.text, blockHighlights, setActiveHighlight)}
          </h2>
        );
      case 'subheading':
        return (
          <h3
            key={block.id}
            data-block-index={idx}
            className="mt-8 mb-2 text-[21px] font-semibold leading-[1.3] text-[var(--ink-primary)]"
          >
            {renderTextWithHighlights(block.text, blockHighlights, setActiveHighlight)}
          </h3>
        );
      case 'quote':
        return (
          <blockquote
            key={block.id}
            data-block-index={idx}
            className="my-8 border-y border-[var(--border-muted)] py-6 font-serif text-[22px] sm:text-[24px] italic leading-[1.5] text-[var(--ink-primary)]"
          >
            {renderTextWithHighlights(block.text, blockHighlights, setActiveHighlight)}
          </blockquote>
        );
      case 'code':
        return (
          <pre
            key={block.id}
            className="my-7 overflow-x-auto rounded-md border border-[var(--border-muted)] bg-[var(--bg-subtle)] p-5 font-mono text-[13.5px] leading-[1.65] text-[var(--ink-primary)]"
          >
            <code>{block.text}</code>
          </pre>
        );
      case 'divider':
        return (
          <div key={block.id} className="my-10 flex items-center justify-center gap-3 text-[var(--ink-tertiary)]">
            <span>·</span>
            <span>·</span>
            <span>·</span>
          </div>
        );
      case 'image':
        return block.url ? (
          <figure key={block.id} className="my-8">
            <img
              src={block.url}
              alt={block.caption ?? ''}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="w-full rounded-sm object-cover"
            />
            {block.caption && (
              <figcaption className="mt-2 text-center text-[13px] text-[var(--ink-secondary)]">
                {block.caption}
              </figcaption>
            )}
          </figure>
        ) : null;
      default:
        return (
          <p key={block.id} data-block-index={idx} className="my-6 editorial-prose">
            {renderTextWithHighlights(block.text, blockHighlights, setActiveHighlight)}
          </p>
        );
    }
  };

  const isAuthor = user?.id === story.author.id;

  return (
    <div className="relative pb-24">
      {/* Hairline reading progress bar */}
      <div className="fixed left-0 top-[57px] z-20 h-[2px] w-full bg-transparent pointer-events-none">
        <div
          className="h-full bg-[var(--accent)] transition-transform duration-100 origin-left"
          style={{ transform: `scaleX(${progress / 100})` }}
        />
      </div>

      <article ref={articleRef} className="mx-auto max-w-[680px] px-5 pt-8 sm:pt-12" onMouseUp={handleTextMouseUp}>
        <button
          onClick={onBack}
          className="mb-8 inline-flex items-center gap-1.5 text-[14px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to feed
        </button>

        {/* Story Title & Subtitle */}
        <h1
          className="font-display text-[34px] sm:text-[42px] font-bold leading-[1.15] tracking-[-0.025em] text-[var(--ink-primary)]"
          style={{ textWrap: 'balance' }}
        >
          {story.title}
        </h1>

        {story.subtitle && (
          <p className="mt-3 text-[19px] sm:text-[22px] leading-[1.4] text-[var(--ink-secondary)]">
            {story.subtitle}
          </p>
        )}

        {/* Author byline row */}
        <div className="mt-7 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => onOpenProfile(story.author.handle)} className="cursor-pointer">
              <Avatar initials={story.author.initials} color={story.author.avatarColor} size="lg" />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 text-[15px]">
                <button
                  onClick={() => onOpenProfile(story.author.handle)}
                  className="font-medium text-[var(--ink-primary)] hover:underline cursor-pointer"
                >
                  {story.author.name}
                </button>
                {!isAuthor && (
                  <>
                    <span className="text-[var(--ink-tertiary)]">·</span>
                    <button
                      onClick={() => onToggleFollow(story.author.id)}
                      className={`text-[14px] font-medium cursor-pointer ${
                        story.author.isFollowing
                          ? 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                          : 'text-[var(--accent)] hover:underline'
                      }`}
                    >
                      {story.author.isFollowing ? 'Following' : 'Follow'}
                    </button>
                  </>
                )}
              </div>
              <p className="text-[13px] text-[var(--ink-secondary)] tabular-nums">
                {story.readTimeMin} min read · {formatStoryDate(story.publishedAt)}
              </p>
            </div>
          </div>

          {isAuthor && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => onEditStory(story)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border-muted)] px-3.5 text-[13px] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" /> Edit
              </button>
              <button
                onClick={() => onDeleteStory(story.id)}
                aria-label="Delete story"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-red-500/10 hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* Classic Medium horizontal engagement bar */}
        <div className="mt-7 flex items-center justify-between border-y border-[var(--border-hairline)] py-3 text-[var(--ink-secondary)]">
          <div className="flex items-center gap-6">
            <button
              onClick={handleClap}
              className="relative inline-flex items-center gap-1.5 text-[14px] hover:text-[var(--ink-primary)] tabular-nums cursor-pointer"
              aria-label="Clap for this story"
            >
              {clapBurst !== null && (
                <span
                  key={clapBurst}
                  className="animate-clap-pop pointer-events-none absolute -top-3 left-0 rounded-full bg-[var(--cta-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--cta-text)]"
                >
                  +{story.myClaps}
                </span>
              )}
              <Hand
                className={`h-[20px] w-[20px] ${story.myClaps > 0 ? 'text-[var(--accent)]' : ''}`}
                strokeWidth={1.6}
              />
              <span>{formatCompactNumber(story.clapsCount)}</span>
            </button>

            <button
              onClick={() => setResponsesOpen(true)}
              className="inline-flex items-center gap-1.5 text-[14px] hover:text-[var(--ink-primary)] tabular-nums cursor-pointer"
              aria-label="Open responses"
            >
              <MessageCircle className="h-[19px] w-[19px]" strokeWidth={1.6} />
              <span>{story.responsesCount}</span>
            </button>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => onToggleSave(story.id)}
              aria-label={story.isSaved ? 'Remove bookmark' : 'Save story'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              {story.isSaved ? (
                <BookmarkCheck className="h-[19px] w-[19px] text-[var(--ink-primary)]" strokeWidth={1.8} />
              ) : (
                <Bookmark className="h-[19px] w-[19px]" strokeWidth={1.6} />
              )}
            </button>
          </div>
        </div>

        {/* Cover image */}
        {story.coverImage && !imgFailed && (
          <figure className="mt-9">
            <img
              src={story.coverImage}
              alt={story.title}
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full aspect-[4/3] object-cover rounded-[2px]"
            />
          </figure>
        )}

        {/* Quiet inline tip for highlighting */}
        <p className="mt-6 text-[12px] text-[var(--ink-tertiary)] flex items-center gap-1.5">
          <Highlighter className="h-3.5 w-3.5" />
          Select any sentence below to highlight it or attach an inline note.
        </p>

        {/* Body Prose */}
        <div className="mt-2">{story.blocks.map((block, idx) => renderBlock(block, idx))}</div>

        {/* Topics row */}
        {story.topics.length > 0 && (
          <div className="mt-12 flex flex-wrap gap-2">
            {story.topics.map((t) => (
              <span
                key={t.slug}
                className="rounded-full bg-[var(--bg-chip)] px-3.5 py-1.5 text-[13px] text-[var(--ink-primary)]"
              >
                {t.name}
              </span>
            ))}
          </div>
        )}

        {/* Inline Highlights & Notes section */}
        {story.highlights.length > 0 && (
          <section className="mt-12 border-t border-[var(--border-hairline)] pt-8">
            <h3 className="text-[16px] font-semibold text-[var(--ink-primary)] tabular-nums">
              Highlights &amp; notes ({story.highlights.length})
            </h3>
            <div className="mt-4 divide-y divide-[var(--border-hairline)]">
              {story.highlights.map((h) => (
                <div key={h.id} className="py-4">
                  <div className="flex items-start justify-between gap-3">
                    <p
                      className="rounded px-1.5 py-1 font-serif text-[16px] italic text-[var(--ink-primary)]"
                      style={{ backgroundColor: h.note ? 'var(--highlight-note)' : 'var(--highlight-bg)' }}
                    >
                      &ldquo;{h.selectedText}&rdquo;
                    </p>
                    {user?.id === h.author.id && (
                      <button
                        onClick={() => handleDeleteHighlight(h.id)}
                        aria-label="Delete highlight"
                        className="shrink-0 p-1.5 text-[var(--ink-tertiary)] hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {h.note && <p className="mt-2 text-[14px] text-[var(--ink-primary)]">{h.note}</p>}
                  <p className="mt-1.5 flex items-center gap-1.5 text-[12px] text-[var(--ink-secondary)]">
                    <span>{h.author.name}</span>
                    {h.isPrivate && (
                      <>
                        <span>·</span>
                        <Lock className="h-3 w-3" />
                        <span>Private note</span>
                      </>
                    )}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Bottom engagement bar */}
        <div className="mt-10 flex items-center justify-between border-y border-[var(--border-hairline)] py-4 text-[var(--ink-secondary)]">
          <div className="flex items-center gap-6">
            <button
              onClick={handleClap}
              className="inline-flex items-center gap-1.5 text-[14px] hover:text-[var(--ink-primary)] tabular-nums cursor-pointer"
            >
              <Hand className={`h-[20px] w-[20px] ${story.myClaps > 0 ? 'text-[var(--accent)]' : ''}`} strokeWidth={1.6} />
              <span>{formatCompactNumber(story.clapsCount)}</span>
            </button>
            <button
              onClick={() => setResponsesOpen(true)}
              className="inline-flex items-center gap-1.5 text-[14px] hover:text-[var(--ink-primary)] tabular-nums cursor-pointer"
            >
              <MessageCircle className="h-[19px] w-[19px]" strokeWidth={1.6} />
              <span>{story.responsesCount} responses</span>
            </button>
          </div>
          <button
            onClick={() => onToggleSave(story.id)}
            className="inline-flex items-center gap-1.5 text-[14px] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            {story.isSaved ? <BookmarkCheck className="h-5 w-5 text-[var(--ink-primary)]" /> : <Bookmark className="h-5 w-5" />}
            <span>{story.isSaved ? 'Saved' : 'Save'}</span>
          </button>
        </div>

        {/* Author footer card */}
        <div className="mt-10 flex items-start justify-between gap-6">
          <div className="flex items-start gap-4">
            <button onClick={() => onOpenProfile(story.author.handle)} className="cursor-pointer">
              <Avatar initials={story.author.initials} color={story.author.avatarColor} size="xl" />
            </button>
            <div>
              <button
                onClick={() => onOpenProfile(story.author.handle)}
                className="text-[20px] font-bold text-[var(--ink-primary)] hover:underline cursor-pointer"
              >
                Written by {story.author.name}
              </button>
              <p className="mt-1 text-[13px] text-[var(--ink-secondary)] tabular-nums">
                {formatCompactNumber(story.author.followersCount)} followers · {formatCompactNumber(story.author.followingCount)} following
              </p>
              <p className="mt-2 text-[14px] leading-[1.5] text-[var(--ink-secondary)] max-w-[440px]">
                {story.author.bio}
              </p>
            </div>
          </div>
          {!isAuthor && (
            <button
              onClick={() => onToggleFollow(story.author.id)}
              className={`shrink-0 rounded-full px-5 py-2 text-[14px] font-medium cursor-pointer ${
                story.author.isFollowing
                  ? 'border border-[var(--border-strong)] text-[var(--ink-primary)]'
                  : 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]'
              }`}
            >
              {story.author.isFollowing ? 'Following' : 'Follow'}
            </button>
          )}
        </div>
      </article>

      {/* Floating text selection popover (Highlight / Note / Copy) */}
      {selectionMenu && (
        <div
          className="fixed z-40 -translate-x-1/2 -translate-y-full rounded-md bg-[var(--popover-bg)] px-2 py-1.5 text-[var(--popover-text)] shadow-xl animate-fade-up"
          style={{ left: selectionMenu.x, top: selectionMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {!noteComposerOpen ? (
            <div className="flex items-center gap-1">
              <button
                onClick={() => saveHighlight('', false)}
                className="inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-[12px] font-medium hover:bg-white/15 cursor-pointer whitespace-nowrap"
              >
                <Highlighter className="h-3.5 w-3.5" /> Highlight
              </button>
              <button
                onClick={() => setNoteComposerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-[12px] font-medium hover:bg-white/15 cursor-pointer whitespace-nowrap"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" /> Note
              </button>
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(`"${selectionMenu.selectedText}" — ${story.author.name}`);
                  setSelectionMenu(null);
                  onToast('Quote copied to clipboard');
                }}
                className="inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-[12px] font-medium hover:bg-white/15 cursor-pointer whitespace-nowrap"
              >
                <Copy className="h-3.5 w-3.5" /> Copy
              </button>
            </div>
          ) : (
            <div className="w-[260px] p-1.5 text-left">
              <textarea
                rows={2}
                autoFocus
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Write a margin note..."
                className="w-full rounded bg-white/10 p-2 text-[12px] text-[var(--popover-text)] placeholder:opacity-60 focus:outline-none"
              />
              <div className="mt-2 flex items-center justify-between text-[11px]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notePrivate}
                    onChange={(e) => setNotePrivate(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  Private
                </label>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setNoteComposerOpen(false)}
                    className="opacity-75 hover:opacity-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => saveHighlight(noteDraft.trim(), notePrivate)}
                    className="rounded bg-[var(--accent)] px-2.5 py-1 font-medium text-white cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Active highlight detail modal */}
      {activeHighlight && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
          onClick={() => setActiveHighlight(null)}
        >
          <div
            className="w-full max-w-sm rounded-md border border-[var(--border-muted)] bg-[var(--bg-elevated)] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-[12px] font-medium text-[var(--ink-secondary)]">
              Highlighted by {activeHighlight.author.name}
              {activeHighlight.isPrivate ? ' · Private' : ''}
            </p>
            <p
              className="mt-3 rounded px-2 py-1.5 font-serif text-[16px] italic text-[var(--ink-primary)]"
              style={{ backgroundColor: activeHighlight.note ? 'var(--highlight-note)' : 'var(--highlight-bg)' }}
            >
              &ldquo;{activeHighlight.selectedText}&rdquo;
            </p>
            {activeHighlight.note && (
              <p className="mt-3 text-[14px] text-[var(--ink-primary)]">{activeHighlight.note}</p>
            )}
            <div className="mt-4 flex items-center justify-end gap-3">
              {user?.id === activeHighlight.author.id && (
                <button
                  onClick={() => handleDeleteHighlight(activeHighlight.id)}
                  className="text-[13px] text-red-600 hover:underline cursor-pointer"
                >
                  Remove
                </button>
              )}
              <button
                onClick={() => setActiveHighlight(null)}
                className="rounded-full bg-[var(--cta-bg)] px-4 py-1.5 text-[13px] text-[var(--cta-text)] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {responsesOpen && (
        <ResponsesDrawer
          storyId={story.id}
          user={user}
          onClose={() => setResponsesOpen(false)}
          onRequireAuth={onRequireAuth}
          onCountChange={(count) => onStoryMutated({ ...story, responsesCount: count })}
        />
      )}
    </div>
  );
}
