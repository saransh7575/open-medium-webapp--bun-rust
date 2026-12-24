import { Check, Lock, Plus, X } from 'lucide-react';
import { useState } from 'react';
import type { ReadingList } from '../../shared/types';

interface SaveListPopoverProps {
  storyId: string;
  lists: ReadingList[];
  onClose: () => void;
  onToggleList: (listId: string, storyId: string) => Promise<void>;
  onCreateList: (name: string, isPrivate: boolean) => Promise<void>;
}

export function SaveListPopover({
  storyId,
  lists,
  onClose,
  onToggleList,
  onCreateList,
}: SaveListPopoverProps) {
  const [newName, setNewName] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [creating, setCreating] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      await onCreateList(newName.trim(), isPrivate);
      setNewName('');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Save to reading list"
    >
      <div
        className="w-full max-w-[380px] rounded-md border border-[var(--border-muted)] bg-[var(--bg-elevated)] p-6 shadow-2xl animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-[18px] font-semibold text-[var(--ink-primary)]">Save to list</h3>
          <button
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 max-h-[240px] space-y-1 overflow-y-auto">
          {lists.map((list) => {
            const saved = list.storyIds.includes(storyId);
            return (
              <button
                key={list.id}
                onClick={() => onToggleList(list.id, storyId)}
                className="flex w-full items-center justify-between rounded-md px-3 py-2.5 text-left hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                      saved
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                        : 'border-[var(--border-muted)]'
                    }`}
                  >
                    {saved && <Check className="h-3.5 w-3.5" strokeWidth={2.5} />}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-medium text-[var(--ink-primary)]">{list.name}</p>
                    <p className="text-[12px] text-[var(--ink-secondary)] tabular-nums">
                      {list.storiesCount} {list.storiesCount === 1 ? 'story' : 'stories'}
                    </p>
                  </div>
                </div>
                {list.isPrivate && <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--ink-tertiary)]" />}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleCreate} className="mt-4 border-t border-[var(--border-hairline)] pt-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Create a new list..."
              className="flex-1 rounded-md border border-[var(--border-muted)] bg-[var(--bg-app)] px-3 py-2 text-[14px] text-[var(--ink-primary)] focus:border-[var(--border-strong)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newName.trim() || creating}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-3.5 py-2 text-[13px] font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-4 w-4" /> Create
            </button>
          </div>
          <label className="inline-flex items-center gap-2 text-[12px] text-[var(--ink-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={isPrivate}
              onChange={(e) => setIsPrivate(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Make this list private
          </label>
        </form>
      </div>
    </div>
  );
}
