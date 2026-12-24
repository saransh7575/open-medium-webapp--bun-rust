import { ArrowLeft, Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { rpc } from '../lib/rpc';
import { formatCompactNumber } from '../lib/utils';
import { Avatar } from './Avatar';
import { StoryCard } from './StoryCard';
import type { ReadingList, StorySummary, UserSession, UserSummary } from '../../shared/types';

interface ProfileViewProps {
  handle: string;
  currentUser: UserSession | null;
  onBack: () => void;
  onOpenStory: (slug: string) => void;
  onToggleSave: (storyId: string) => void;
  onToggleFollow: (userId: string) => void;
  onProfileUpdated: (user: UserSession) => void;
  onToast: (msg: string) => void;
}

export function ProfileView({
  handle,
  currentUser,
  onBack,
  onOpenStory,
  onToggleSave,
  onToggleFollow,
  onProfileUpdated,
  onToast,
}: ProfileViewProps) {
  const [data, setData] = useState<{
    user: UserSummary;
    stories: StorySummary[];
    lists: ReadingList[];
  } | null>(null);
  const [tab, setTab] = useState<'stories' | 'lists'>('stories');
  const [editing, setEditing] = useState(false);
  const [bioDraft, setBioDraft] = useState('');
  const [nameDraft, setNameDraft] = useState('');

  useEffect(() => {
    rpc.call<{ user: UserSummary; stories: StorySummary[]; lists: ReadingList[] }>('users.profile', { handle }).then((res) => {
      setData(res);
      setBioDraft(res.user.bio);
      setNameDraft(res.user.name);
    });
  }, [handle]);

  const isMe = currentUser?.handle === handle || currentUser?.id === data?.user.id;

  const saveBio = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated = await rpc.call<UserSession>('users.updateProfile', {
      name: nameDraft,
      bio: bioDraft,
    });
    onProfileUpdated(updated);
    setData((prev) =>
      prev ? { ...prev, user: { ...prev.user, name: updated.name, bio: updated.bio, initials: updated.initials } } : prev
    );
    setEditing(false);
    onToast('Profile updated');
  };

  if (!data) {
    return (
      <div className="mx-auto max-w-[760px] px-5 py-16 text-center text-[14px] text-[var(--ink-secondary)]">
        Loading profile...
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-[760px] px-5 py-10 pb-24">
      <button
        onClick={onBack}
        className="mb-8 inline-flex items-center gap-1.5 text-[14px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" /> Back
      </button>

      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6">
        <div className="flex items-start gap-5">
          <Avatar initials={data.user.initials} color={data.user.avatarColor} size="xl" />
          <div>
            <h1 className="font-display text-[32px] sm:text-[38px] font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
              {data.user.name}
            </h1>
            <p className="mt-1 text-[14px] text-[var(--ink-secondary)] tabular-nums">
              @{data.user.handle} · {formatCompactNumber(data.user.followersCount)} followers ·{' '}
              {formatCompactNumber(data.user.followingCount)} following
            </p>
            <p className="mt-3 max-w-[460px] text-[15px] leading-[1.5] text-[var(--ink-primary)]">
              {data.user.bio || 'No bio added yet.'}
            </p>
          </div>
        </div>

        <div className="shrink-0">
          {isMe ? (
            <button
              onClick={() => setEditing((o) => !o)}
              className="rounded-full border border-[var(--border-muted)] px-4 py-2 text-[13px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              Edit profile
            </button>
          ) : (
            <button
              onClick={() => {
                onToggleFollow(data.user.id);
                setData((prev) =>
                  prev
                    ? {
                        ...prev,
                        user: {
                          ...prev.user,
                          isFollowing: !prev.user.isFollowing,
                          followersCount: prev.user.followersCount + (prev.user.isFollowing ? -1 : 1),
                        },
                      }
                    : prev
                );
              }}
              className={`rounded-full px-5 py-2 text-[14px] font-medium cursor-pointer ${
                data.user.isFollowing
                  ? 'border border-[var(--border-strong)] text-[var(--ink-primary)]'
                  : 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]'
              }`}
            >
              {data.user.isFollowing ? 'Following' : 'Follow'}
            </button>
          )}
        </div>
      </div>

      {editing && (
        <form
          onSubmit={saveBio}
          className="mt-6 rounded-md border border-[var(--border-muted)] bg-[var(--bg-subtle)] p-5 space-y-3"
        >
          <input
            type="text"
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            className="w-full rounded border border-[var(--border-muted)] bg-[var(--bg-app)] px-3 py-2 text-[14px] text-[var(--ink-primary)] focus:outline-none"
          />
          <textarea
            rows={2}
            value={bioDraft}
            onChange={(e) => setBioDraft(e.target.value)}
            placeholder="Write a short bio..."
            className="w-full rounded border border-[var(--border-muted)] bg-[var(--bg-app)] px-3 py-2 text-[14px] text-[var(--ink-primary)] focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-3 py-1.5 text-[13px] text-[var(--ink-secondary)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-4 py-1.5 text-[13px] font-medium text-white cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" /> Save
            </button>
          </div>
        </form>
      )}

      <div className="mt-8 flex items-center gap-7 border-b border-[var(--border-hairline)] text-[14px]">
        <button
          onClick={() => setTab('stories')}
          className={`pb-3 border-b-2 cursor-pointer ${
            tab === 'stories'
              ? 'border-[var(--border-strong)] text-[var(--ink-primary)] font-medium'
              : 'border-transparent text-[var(--ink-secondary)]'
          }`}
        >
          Home ({data.stories.length})
        </button>
        <button
          onClick={() => setTab('lists')}
          className={`pb-3 border-b-2 cursor-pointer ${
            tab === 'lists'
              ? 'border-[var(--border-strong)] text-[var(--ink-primary)] font-medium'
              : 'border-transparent text-[var(--ink-secondary)]'
          }`}
        >
          Lists ({data.lists.length})
        </button>
      </div>

      {tab === 'stories' ? (
        data.stories.length === 0 ? (
          <p className="py-12 text-center text-[14px] text-[var(--ink-secondary)]">No published stories yet.</p>
        ) : (
          data.stories.map((s) => (
            <StoryCard
              key={s.id}
              story={s}
              onOpenStory={onOpenStory}
              onOpenProfile={() => {}}
              onToggleSave={onToggleSave}
            />
          ))
        )
      ) : (
        <div className="mt-6 space-y-4">
          {data.lists.length === 0 ? (
            <p className="py-10 text-center text-[14px] text-[var(--ink-secondary)]">No public reading lists.</p>
          ) : (
            data.lists.map((l) => (
              <div
                key={l.id}
                className="rounded-md border border-[var(--border-muted)] bg-[var(--bg-subtle)] p-5"
              >
                <h3 className="text-[18px] font-bold text-[var(--ink-primary)]">{l.name}</h3>
                <p className="mt-1 text-[13px] text-[var(--ink-secondary)] tabular-nums">
                  {l.storiesCount} {l.storiesCount === 1 ? 'story' : 'stories'}
                </p>
              </div>
            ))
          )}
        </div>
      )}
    </main>
  );
}
