import {
  ArrowLeft,
  Code,
  Heading2,
  Image as ImageIcon,
  Minus,
  Plus,
  Quote,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { rpc } from '../lib/rpc';
import { COVER_GALLERY } from '../lib/utils';
import type { BlockType, StoryBlock, StoryDetail, Topic } from '../../shared/types';

interface EditorStudioProps {
  initialStory: StoryDetail | null;
  topics: Topic[];
  onCancel: () => void;
  onPublished: (story: StoryDetail) => void;
  onToast: (msg: string) => void;
}

const makeBlock = (type: BlockType = 'paragraph', text = ''): StoryBlock => ({
  id: `blk_${Math.random().toString(36).slice(2, 10)}`,
  type,
  text,
});

export function EditorStudio({
  initialStory,
  topics,
  onCancel,
  onPublished,
  onToast,
}: EditorStudioProps) {
  const [storyId, setStoryId] = useState<string | undefined>(initialStory?.id);
  const [title, setTitle] = useState(initialStory?.title ?? '');
  const [subtitle, setSubtitle] = useState(initialStory?.subtitle ?? '');
  const [coverImage, setCoverImage] = useState<string | null>(initialStory?.coverImage ?? null);
  const [selectedTopics, setSelectedTopics] = useState<string[]>(
    initialStory?.topics.map((t) => t.slug) ?? ['technology']
  );
  const [blocks, setBlocks] = useState<StoryBlock[]>(
    initialStory?.blocks.length ? initialStory.blocks : [makeBlock('paragraph', '')]
  );
  const [saveLabel, setSaveLabel] = useState<'Idle' | 'Saving...' | 'Saved'>('Idle');
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [coverPickerOpen, setCoverPickerOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [customTopic, setCustomTopic] = useState('');
  const didMount = useRef(false);

  const wordCount = useMemo(() => {
    const joined = `${title} ${subtitle} ${blocks.map((b) => b.text).join(' ')}`.trim();
    return joined ? joined.split(/\s+/).length : 0;
  }, [title, subtitle, blocks]);
  const readTime = Math.max(1, Math.round(wordCount / 220));

  // Debounced autosave draft into SQLite over binary WebSocket RPC
  useEffect(() => {
    if (!didMount.current) {
      didMount.current = true;
      return;
    }
    if (!title.trim() && blocks.every((b) => !b.text.trim())) return;

    setSaveLabel('Saving...');
    const timer = window.setTimeout(async () => {
      try {
        const saved = await rpc.call<StoryDetail>('stories.save', {
          id: storyId,
          title: title.trim() || 'Untitled story',
          subtitle: subtitle.trim(),
          blocks,
          coverImage,
          topics: selectedTopics,
          status: initialStory?.status === 'published' ? 'published' : 'draft',
        });
        setStoryId(saved.id);
        setSaveLabel('Saved');
      } catch {
        setSaveLabel('Idle');
      }
    }, 900);
    return () => window.clearTimeout(timer);
  }, [title, subtitle, blocks, coverImage, selectedTopics, storyId, initialStory?.status]);

  const updateBlock = (id: string, patch: Partial<StoryBlock>) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const addBlock = (type: BlockType) => {
    setBlocks((prev) => [...prev, makeBlock(type, '')]);
  };

  const removeBlock = (id: string) => {
    setBlocks((prev) => (prev.length <= 1 ? [makeBlock('paragraph', '')] : prev.filter((b) => b.id !== id)));
  };

  const toggleTopic = (slug: string) => {
    setSelectedTopics((prev) => {
      if (prev.includes(slug)) return prev.filter((s) => s !== slug);
      if (prev.length >= 5) {
        onToast('Up to 5 topics per story');
        return prev;
      }
      return [...prev, slug];
    });
  };

  const handlePublish = async () => {
    if (!title.trim()) {
      onToast('Add a title before publishing');
      return;
    }
    setPublishing(true);
    try {
      const saved = await rpc.call<StoryDetail>('stories.save', {
        id: storyId,
        title: title.trim(),
        subtitle: subtitle.trim(),
        blocks: blocks.filter((b) => b.type === 'divider' || b.text.trim().length > 0),
        coverImage,
        topics: selectedTopics,
        status: 'published',
      });
      rpc.storyCache.set(saved.slug, saved);
      onPublished(saved);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to publish story.');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-app)] pb-28">
      {/* Minimal Medium editor bar */}
      <header className="sticky top-0 z-30 h-[60px] border-b border-[var(--border-hairline)] bg-[var(--bg-app)]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-full max-w-[1040px] items-center justify-between gap-4 px-5">
          <div className="flex items-center gap-4 min-w-0">
            <button
              onClick={onCancel}
              className="inline-flex items-center gap-1.5 text-[14px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Back</span>
            </button>
            <span className="font-display text-[22px] font-bold tracking-[-0.03em] text-[var(--ink-primary)]">
              OpenMedium
            </span>
            <span className="text-[12px] text-[var(--ink-tertiary)] tabular-nums truncate">
              {saveLabel === 'Idle' ? `${wordCount} words · ${readTime} min read` : saveLabel}
            </span>
          </div>

          <button
            onClick={() => setPublishModalOpen(true)}
            className="rounded-full bg-[var(--accent)] px-4 py-1.5 text-[13px] font-medium text-white hover:bg-[var(--accent-hover)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {initialStory?.status === 'published' ? 'Save & update' : 'Publish'}
          </button>
        </div>
      </header>

      {/* Borderless calm writing canvas */}
      <main className="mx-auto max-w-[700px] px-5 pt-10">
        {coverImage ? (
          <div className="group relative mb-8 overflow-hidden rounded-sm">
            <img
              src={coverImage}
              alt="Story cover"
              className="w-full aspect-[4/3] object-cover max-h-[380px]"
            />
            <button
              onClick={() => setCoverImage(null)}
              className="absolute right-3 top-3 rounded-full bg-black/65 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-black cursor-pointer"
            >
              Remove cover
            </button>
          </div>
        ) : (
          <button
            onClick={() => setCoverPickerOpen(true)}
            className="mb-6 inline-flex items-center gap-2 rounded-full border border-[var(--border-muted)] px-3.5 py-1.5 text-[13px] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <ImageIcon className="h-4 w-4" /> Add cover image
          </button>
        )}

        <textarea
          rows={2}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title"
          className="w-full resize-none bg-transparent font-display text-[36px] sm:text-[42px] font-bold leading-[1.15] tracking-[-0.02em] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)]/60 focus:outline-none"
        />

        <input
          type="text"
          value={subtitle}
          onChange={(e) => setSubtitle(e.target.value)}
          placeholder="Add a subtitle..."
          className="mt-2 w-full bg-transparent text-[20px] leading-[1.4] text-[var(--ink-secondary)] placeholder:text-[var(--ink-tertiary)]/60 focus:outline-none"
        />

        {/* Structured content blocks */}
        <div className="mt-8 space-y-5">
          {blocks.map((block) => (
            <div key={block.id} className="group relative">
              {block.type === 'divider' ? (
                <div className="flex items-center justify-center gap-4 py-4 text-[var(--ink-tertiary)]">
                  <span>·</span>
                  <span>·</span>
                  <span>·</span>
                </div>
              ) : block.type === 'heading' ? (
                <input
                  type="text"
                  value={block.text}
                  onChange={(e) => updateBlock(block.id, { text: e.target.value })}
                  placeholder="Section heading..."
                  className="w-full bg-transparent text-[26px] font-bold tracking-[-0.02em] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)]/50 focus:outline-none"
                />
              ) : block.type === 'quote' ? (
                <textarea
                  rows={2}
                  value={block.text}
                  onChange={(e) => updateBlock(block.id, { text: e.target.value })}
                  placeholder="Pull quote..."
                  className="w-full resize-none border-y border-[var(--border-muted)] bg-transparent py-4 font-serif text-[22px] italic leading-[1.5] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)]/50 focus:outline-none"
                />
              ) : block.type === 'code' ? (
                <textarea
                  rows={4}
                  value={block.text}
                  onChange={(e) => updateBlock(block.id, { text: e.target.value })}
                  placeholder="// Code snippet..."
                  className="w-full resize-y rounded-md border border-[var(--border-muted)] bg-[var(--bg-subtle)] p-4 font-mono text-[13.5px] leading-[1.6] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)]/60 focus:outline-none"
                />
              ) : (
                <textarea
                  rows={Math.max(2, Math.ceil(block.text.length / 80))}
                  value={block.text}
                  onChange={(e) => updateBlock(block.id, { text: e.target.value })}
                  placeholder="Tell your story..."
                  className="w-full resize-none bg-transparent editorial-prose placeholder:text-[var(--ink-tertiary)]/50 focus:outline-none"
                />
              )}

              <button
                onClick={() => removeBlock(block.id)}
                aria-label="Remove block"
                className="absolute -right-2 top-1 hidden h-7 w-7 items-center justify-center rounded-full text-[var(--ink-tertiary)] hover:bg-[var(--bg-subtle)] hover:text-red-500 group-hover:inline-flex cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        {/* Calm block insertion toolbar */}
        <div className="mt-10 flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-6">
          <span className="mr-2 text-[12px] text-[var(--ink-tertiary)]">Add block</span>
          <button
            onClick={() => addBlock('paragraph')}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-muted)] px-3 py-1.5 text-[12px] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <Type className="h-3.5 w-3.5" /> Paragraph
          </button>
          <button
            onClick={() => addBlock('heading')}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-muted)] px-3 py-1.5 text-[12px] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <Heading2 className="h-3.5 w-3.5" /> Heading
          </button>
          <button
            onClick={() => addBlock('quote')}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-muted)] px-3 py-1.5 text-[12px] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <Quote className="h-3.5 w-3.5" /> Quote
          </button>
          <button
            onClick={() => addBlock('code')}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-muted)] px-3 py-1.5 text-[12px] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <Code className="h-3.5 w-3.5" /> Code
          </button>
          <button
            onClick={() => addBlock('divider')}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-muted)] px-3 py-1.5 text-[12px] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" /> Divider
          </button>
        </div>
      </main>

      {/* Cover gallery modal */}
      {coverPickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setCoverPickerOpen(false)}
        >
          <div
            className="w-full max-w-[600px] rounded-md border border-[var(--border-muted)] bg-[var(--bg-elevated)] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[18px] font-semibold text-[var(--ink-primary)]">Choose cover art</h3>
              <button onClick={() => setCoverPickerOpen(false)} className="p-1 text-[var(--ink-secondary)] cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
              {COVER_GALLERY.map((c) => (
                <button
                  key={c.url}
                  onClick={() => {
                    setCoverImage(c.url);
                    setCoverPickerOpen(false);
                  }}
                  className="group overflow-hidden rounded border border-[var(--border-hairline)] text-left hover:border-[var(--border-strong)] cursor-pointer"
                >
                  <img src={c.url} alt={c.label} className="w-full aspect-[4/3] object-cover" />
                  <p className="px-2 py-1.5 text-[12px] text-[var(--ink-secondary)]">{c.label}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Publish modal */}
      {publishModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setPublishModalOpen(false)}
        >
          <div
            className="w-full max-w-[520px] rounded-md border border-[var(--border-muted)] bg-[var(--bg-elevated)] p-7 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[20px] font-semibold text-[var(--ink-primary)]">Story Preview</h3>
              <button onClick={() => setPublishModalOpen(false)} className="p-1 text-[var(--ink-secondary)] cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-3 text-[18px] font-bold text-[var(--ink-primary)]">{title || 'Untitled story'}</p>
            <p className="mt-1 text-[14px] text-[var(--ink-secondary)]">{subtitle || 'No subtitle added yet.'}</p>

            <div className="mt-6">
              <p className="text-[13px] font-medium text-[var(--ink-primary)]">
                Add or change topics (up to 5)
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {topics.slice(0, 10).map((t) => {
                  const active = selectedTopics.includes(t.slug);
                  return (
                    <button
                      key={t.slug}
                      type="button"
                      onClick={() => toggleTopic(t.slug)}
                      className={`rounded-full px-3 py-1.5 text-[12px] transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--cta-bg)] text-[var(--cta-text)] font-medium'
                          : 'bg-[var(--bg-chip)] text-[var(--ink-primary)] hover:bg-[var(--bg-chip-hover)]'
                      }`}
                    >
                      {t.name}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={customTopic}
                  onChange={(e) => setCustomTopic(e.target.value)}
                  placeholder="Add custom topic..."
                  className="flex-1 rounded border border-[var(--border-muted)] bg-[var(--bg-app)] px-3 py-1.5 text-[13px] text-[var(--ink-primary)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const slug = customTopic.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
                    if (slug) toggleTopic(slug);
                    setCustomTopic('');
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border-muted)] px-3 py-1.5 text-[12px] text-[var(--ink-primary)] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </div>
            </div>

            <div className="mt-7 flex items-center justify-end gap-3">
              <button
                onClick={() => setPublishModalOpen(false)}
                className="px-4 py-2 text-[14px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                disabled={publishing}
                onClick={handlePublish}
                className="rounded-full bg-[var(--accent)] px-6 py-2 text-[14px] font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer"
              >
                {publishing ? 'Publishing...' : 'Publish now'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
