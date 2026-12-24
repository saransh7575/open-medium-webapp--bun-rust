import { formatStoryDate } from '../lib/utils';
import { Avatar } from './Avatar';
import type { StorySummary, Topic, UserSummary } from '../../shared/types';

interface RightSidebarProps {
  staffPicks: StorySummary[];
  topics: Topic[];
  whoToFollow: UserSummary[];
  activeTopic: string;
  onOpenStory: (slug: string) => void;
  onOpenProfile: (handle: string) => void;
  onSelectTopic: (slug: string) => void;
  onToggleFollow: (userId: string) => void;
  onOpenStack: () => void;
}

export function RightSidebar({
  staffPicks,
  topics,
  whoToFollow,
  activeTopic,
  onOpenStory,
  onOpenProfile,
  onSelectTopic,
  onToggleFollow,
  onOpenStack,
}: RightSidebarProps) {
  return (
    <aside className="hidden lg:block w-[340px] shrink-0 border-l border-[var(--border-hairline)] pl-9 pr-2 pt-8 pb-12">
      <div className="sticky top-[80px] space-y-10">
        {/* Staff Picks */}
        <section>
          <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
            Staff Picks
          </h3>
          <div className="mt-4 space-y-5">
            {staffPicks.map((pick) => (
              <div key={pick.id}>
                <button
                  onClick={() => onOpenProfile(pick.author.handle)}
                  className="inline-flex items-center gap-2 text-[12px] text-[var(--ink-primary)] hover:underline cursor-pointer"
                >
                  <Avatar initials={pick.author.initials} color={pick.author.avatarColor} size="xs" />
                  <span className="font-medium">{pick.author.name}</span>
                </button>
                <button
                  onClick={() => onOpenStory(pick.slug)}
                  className="mt-1.5 block text-left text-[15px] font-bold leading-[1.3] tracking-[-0.01em] text-[var(--ink-primary)] hover:opacity-80 cursor-pointer"
                >
                  {pick.title}
                </button>
                <p className="mt-1 text-[12px] text-[var(--ink-secondary)]">
                  {formatStoryDate(pick.publishedAt)}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Recommended Topics (functional filter buttons) */}
        <section>
          <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
            Recommended topics
          </h3>
          <div className="mt-4 flex flex-wrap gap-2">
            {topics.slice(0, 8).map((t) => {
              const active = activeTopic === t.slug;
              return (
                <button
                  key={t.slug}
                  onClick={() => onSelectTopic(active ? '' : t.slug)}
                  className={`rounded-full px-3.5 py-2 text-[13px] transition-colors whitespace-nowrap cursor-pointer ${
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
        </section>

        {/* Who to follow */}
        <section>
          <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--ink-primary)]">
            Who to follow
          </h3>
          <div className="mt-4 space-y-4">
            {whoToFollow.map((person) => (
              <div key={person.id} className="flex items-start justify-between gap-3">
                <button
                  onClick={() => onOpenProfile(person.handle)}
                  className="flex min-w-0 items-start gap-3 text-left cursor-pointer"
                >
                  <Avatar initials={person.initials} color={person.avatarColor} size="md" />
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-bold text-[var(--ink-primary)]">
                      {person.name}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[12px] leading-[1.35] text-[var(--ink-secondary)]">
                      {person.bio}
                    </p>
                  </div>
                </button>
                <button
                  onClick={() => onToggleFollow(person.id)}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    person.isFollowing
                      ? 'bg-[var(--cta-bg)] text-[var(--cta-text)]'
                      : 'border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {person.isFollowing ? 'Following' : 'Follow'}
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Quiet editorial footer */}
        <footer className="border-t border-[var(--border-hairline)] pt-5 flex flex-wrap gap-x-3 gap-y-1.5 text-[12px] text-[var(--ink-tertiary)]">
          <button onClick={onOpenStack} className="hover:text-[var(--ink-primary)] cursor-pointer">
            Stack &amp; Export
          </button>
          <span>SQLite WAL</span>
          <span>Binary WS RPC</span>
          <span>Bun Build</span>
        </footer>
      </div>
    </aside>
  );
}
