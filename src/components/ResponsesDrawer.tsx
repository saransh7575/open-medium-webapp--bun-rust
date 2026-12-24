import { Heart, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { rpc } from '../lib/rpc';
import { formatStoryDate } from '../lib/utils';
import { Avatar } from './Avatar';
import type { ResponseItem, UserSession } from '../../shared/types';

interface ResponsesDrawerProps {
  storyId: string;
  user: UserSession | null;
  onClose: () => void;
  onRequireAuth: () => void;
  onCountChange: (count: number) => void;
}

export function ResponsesDrawer({
  storyId,
  user,
  onClose,
  onRequireAuth,
  onCountChange,
}: ResponsesDrawerProps) {
  const [items, setItems] = useState<ResponseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState<ResponseItem | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    rpc
      .call<ResponseItem[]>('responses.list', { storyId })
      .then((res) => {
        if (active) setItems(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const unsub = rpc.onEvent((evt) => {
      if (evt.event === 'response_added' && evt.payload.storyId === storyId) {
        const incoming = evt.payload.response as ResponseItem;
        setItems((prev) => (prev.some((i) => i.id === incoming.id) ? prev : [...prev, incoming]));
        if (typeof evt.payload.responsesCount === 'number') {
          onCountChange(evt.payload.responsesCount);
        }
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, [storyId, onCountChange]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!body.trim()) return;
    setSubmitting(true);
    try {
      const res = await rpc.call<{ response: ResponseItem; responsesCount: number }>('responses.create', {
        storyId,
        parentId: replyTo?.id ?? null,
        body: body.trim(),
      });
      setItems((prev) => (prev.some((i) => i.id === res.response.id) ? prev : [...prev, res.response]));
      onCountChange(res.responsesCount);
      setBody('');
      setReplyTo(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleClapResponse = async (id: string) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setItems((prev) => prev.map((r) => (r.id === id ? { ...r, clapsCount: r.clapsCount + 1 } : r)));
    await rpc.call('responses.clap', { id });
  };

  const roots = items.filter((r) => !r.parentId);
  const repliesByParent = new Map<string, ResponseItem[]>();
  for (const r of items) {
    if (!r.parentId) continue;
    const arr = repliesByParent.get(r.parentId) ?? [];
    arr.push(r);
    repliesByParent.set(r.parentId, arr);
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/35" onClick={onClose}>
      <aside
        className="flex h-full w-full max-w-[420px] flex-col border-l border-[var(--border-muted)] bg-[var(--bg-elevated)] shadow-2xl animate-drawer-right"
        onClick={(e) => e.stopPropagation()}
        aria-label="Responses"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-6 py-4">
          <h2 className="text-[19px] font-semibold text-[var(--ink-primary)] tabular-nums">
            Responses ({items.length})
          </h2>
          <button
            onClick={onClose}
            aria-label="Close responses"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-[var(--border-hairline)] p-6">
          {user && (
            <div className="mb-3 flex items-center gap-2.5 text-[14px]">
              <Avatar initials={user.initials} color={user.avatarColor} size="sm" />
              <span className="font-medium text-[var(--ink-primary)]">{user.name}</span>
            </div>
          )}
          {replyTo && (
            <div className="mb-2 flex items-center justify-between rounded bg-[var(--bg-subtle)] px-3 py-1.5 text-[12px] text-[var(--ink-secondary)]">
              <span className="truncate">Replying to {replyTo.author.name}</span>
              <button onClick={() => setReplyTo(null)} className="ml-2 font-medium hover:text-[var(--ink-primary)] cursor-pointer">
                Cancel
              </button>
            </div>
          )}
          <form onSubmit={handleSubmit}>
            <textarea
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={user ? 'What are your thoughts?' : 'Sign in to share a response...'}
              className="w-full resize-none rounded-md border border-[var(--border-muted)] bg-[var(--bg-app)] p-3 text-[14px] text-[var(--ink-primary)] placeholder:text-[var(--ink-tertiary)] focus:border-[var(--border-strong)] focus:outline-none"
            />
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="submit"
                disabled={submitting || !body.trim()}
                className="rounded-full bg-[var(--accent)] px-4 py-1.5 text-[13px] font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-40 cursor-pointer"
              >
                Respond
              </button>
            </div>
          </form>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 divide-y divide-[var(--border-hairline)]">
          {loading ? (
            <p className="py-8 text-center text-[14px] text-[var(--ink-secondary)]">Loading responses...</p>
          ) : roots.length === 0 ? (
            <p className="py-10 text-center text-[14px] text-[var(--ink-secondary)]">
              No responses yet. Start the conversation above.
            </p>
          ) : (
            roots.map((r) => (
              <div key={r.id} className="py-5">
                <div className="flex items-center gap-2.5">
                  <Avatar initials={r.author.initials} color={r.author.avatarColor} size="sm" />
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-[var(--ink-primary)]">{r.author.name}</p>
                    <p className="text-[12px] text-[var(--ink-secondary)]">{formatStoryDate(r.createdAt)}</p>
                  </div>
                </div>
                <p className="mt-3 text-[15px] leading-[1.55] text-[var(--ink-primary)] whitespace-pre-wrap">
                  {r.body}
                </p>
                <div className="mt-3 flex items-center gap-5 text-[13px] text-[var(--ink-secondary)]">
                  <button
                    onClick={() => handleClapResponse(r.id)}
                    className="inline-flex items-center gap-1.5 hover:text-[var(--ink-primary)] tabular-nums cursor-pointer"
                  >
                    <Heart className="h-4 w-4" strokeWidth={1.6} />
                    <span>{r.clapsCount}</span>
                  </button>
                  <button
                    onClick={() => setReplyTo(r)}
                    className="hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    Reply
                  </button>
                </div>

                {/* Threaded child replies */}
                {(repliesByParent.get(r.id) ?? []).length > 0 && (
                  <div className="mt-4 ml-6 space-y-4 border-t border-[var(--border-hairline)] pt-4">
                    {(repliesByParent.get(r.id) ?? []).map((child) => (
                      <div key={child.id}>
                        <div className="flex items-center gap-2">
                          <Avatar initials={child.author.initials} color={child.author.avatarColor} size="xs" />
                          <span className="text-[13px] font-medium text-[var(--ink-primary)]">
                            {child.author.name}
                          </span>
                          <span className="text-[12px] text-[var(--ink-tertiary)]">
                            {formatStoryDate(child.createdAt)}
                          </span>
                        </div>
                        <p className="mt-2 text-[14px] leading-[1.5] text-[var(--ink-primary)]">{child.body}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
