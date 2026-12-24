import { Bookmark, BookmarkCheck, MessageCircle, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { formatCompactNumber, formatStoryDate } from '../lib/utils';
import { Avatar } from './Avatar';
import type { StorySummary } from '../../shared/types';

interface StoryCardProps {
  story: StorySummary;
  onOpenStory: (slug: string) => void;
  onOpenProfile: (handle: string) => void;
  onToggleSave: (storyId: string) => void;
}

export function StoryCard({ story, onOpenStory, onOpenProfile, onToggleSave }: StoryCardProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <article className="group border-b border-[var(--border-hairline)] py-7 first:pt-5">
      {/* Quiet author byline — zero static pills */}
      <div className="flex items-center gap-2 text-[13px] text-[var(--ink-secondary)]">
        <button
          onClick={() => onOpenProfile(story.author.handle)}
          className="inline-flex items-center gap-2 hover:text-[var(--ink-primary)] cursor-pointer"
        >
          <Avatar initials={story.author.initials} color={story.author.avatarColor} size="xs" />
          <span className="font-medium text-[var(--ink-primary)]">{story.author.name}</span>
        </button>
        {story.topics[0] && (
          <>
            <span aria-hidden="true">·</span>
            <span>in {story.topics[0].name}</span>
          </>
        )}
      </div>

      {/* Main horizontal story content */}
      <div className="mt-2.5 flex items-start justify-between gap-6 sm:gap-10">
        <div className="min-w-0 flex-1">
          <button
            onClick={() => onOpenStory(story.slug)}
            className="block w-full text-left cursor-pointer"
          >
            <h2 className="text-[20px] sm:text-[23px] font-bold leading-[1.22] tracking-[-0.02em] text-[var(--ink-primary)] group-hover:opacity-90 transition-opacity">
              {story.title}
            </h2>
            {story.subtitle && (
              <p className="mt-1.5 line-clamp-2 text-[15px] leading-[1.48] text-[var(--ink-secondary)]">
                {story.subtitle}
              </p>
            )}
          </button>

          {/* Unboxed metadata row with typographic separators */}
          <div className="mt-5 flex items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-[var(--ink-secondary)] tabular-nums">
              {story.isStaffPick && (
                <Sparkles className="h-3.5 w-3.5 text-[#FFC017]" aria-label="Staff pick" />
              )}
              <span>{formatStoryDate(story.publishedAt)}</span>
              <span aria-hidden="true">·</span>
              <span>{story.readTimeMin} min read</span>
              <span aria-hidden="true">·</span>
              <span>{formatCompactNumber(story.clapsCount)} claps</span>
              <span aria-hidden="true">·</span>
              <button
                onClick={() => onOpenStory(story.slug)}
                className="inline-flex items-center gap-1 hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.7} />
                <span>{story.responsesCount}</span>
              </button>
            </div>

            <button
              onClick={() => onToggleSave(story.id)}
              aria-label={story.isSaved ? 'Remove from reading list' : 'Save to reading list'}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
            >
              {story.isSaved ? (
                <BookmarkCheck className="h-[19px] w-[19px] text-[var(--ink-primary)]" strokeWidth={1.8} />
              ) : (
                <Bookmark className="h-[19px] w-[19px]" strokeWidth={1.6} />
              )}
            </button>
          </div>
        </div>

        {/* Fixed aspect-ratio lazy thumbnail (zero CLS) */}
        {story.coverImage && (
          <button
            onClick={() => onOpenStory(story.slug)}
            className="w-[88px] sm:w-[160px] shrink-0 aspect-[4/3] overflow-hidden rounded-[2px] bg-[var(--bg-subtle)] cursor-pointer"
            aria-label={`Read ${story.title}`}
          >
            {!imgFailed ? (
              <img
                src={story.coverImage}
                alt={story.title}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
            ) : (
              <div className="h-full w-full bg-[var(--bg-chip)] flex items-center justify-center p-2 text-center">
                <span className="font-serif text-xs italic text-[var(--ink-tertiary)] line-clamp-2">
                  {story.topics[0]?.name ?? 'Essay'}
                </span>
              </div>
            )}
          </button>
        )}
      </div>
    </article>
  );
}
