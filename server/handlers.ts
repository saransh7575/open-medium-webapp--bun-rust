import crypto from 'crypto';
import {
  blocksToPlainText,
  computeReadTime,
  computeWordCount,
  createSessionToken,
  db,
  hashPassword,
  hashToken,
  syncStoryFts,
  verifyPassword,
} from './db.js';
import type {
  BootstrapPayload,
  HighlightItem,
  ReadingList,
  ResponseItem,
  RpcEvent,
  RpcRequest,
  RpcResponse,
  StoryBlock,
  StoryDetail,
  StorySummary,
  Topic,
  UserSession,
  UserSummary,
} from '../shared/types.js';

export type BroadcastFn = (event: RpcEvent) => void;

function safeUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/src/assets/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return trimmed;
  } catch {
    return null;
  }
  return null;
}

function makeSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 56);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'story'}-${suffix}`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getUserFromToken(token?: string | null): UserSession | null {
  if (!token || typeof token !== 'string') return null;
  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.handle, u.email, u.bio, u.avatar_color, u.initials,
              u.verified, u.theme, u.followers_count, u.following_count,
              (SELECT COUNT(*) FROM stories s WHERE s.author_id = u.id AND s.status = 'published') AS stories_count,
              (SELECT COUNT(*) FROM reading_lists l WHERE l.user_id = u.id) AS lists_count
       FROM sessions sess
       JOIN users u ON u.id = sess.user_id
       WHERE sess.token_hash = ? AND sess.expires_at > datetime('now')`
    )
    .get(tokenHash) as Record<string, unknown> | undefined;

  if (!row) return null;
  return {
    id: String(row.id),
    name: String(row.name),
    handle: String(row.handle),
    email: String(row.email),
    bio: String(row.bio),
    avatarColor: String(row.avatar_color),
    initials: String(row.initials),
    verified: Boolean(row.verified),
    theme: row.theme === 'dark' ? 'dark' : 'light',
    followersCount: Number(row.followers_count),
    followingCount: Number(row.following_count),
    storiesCount: Number(row.stories_count),
    listsCount: Number(row.lists_count),
  };
}

function requireUser(token?: string | null): UserSession {
  const user = getUserFromToken(token);
  if (!user) throw new Error('Please sign in to continue.');
  return user;
}

function getTopicsForStories(storyIds: string[]): Map<string, { slug: string; name: string }[]> {
  const map = new Map<string, { slug: string; name: string }[]>();
  if (storyIds.length === 0) return map;
  const placeholders = storyIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT st.story_id, t.slug, t.name
       FROM story_topics st
       JOIN topics t ON t.slug = st.topic_slug
       WHERE st.story_id IN (${placeholders})`
    )
    .all(...storyIds) as { story_id: string; slug: string; name: string }[];

  for (const r of rows) {
    const arr = map.get(r.story_id) ?? [];
    arr.push({ slug: r.slug, name: r.name });
    map.set(r.story_id, arr);
  }
  return map;
}

function hydrateStorySummaries(rows: Record<string, unknown>[], viewerId: string | null): StorySummary[] {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => String(r.id));
  const topicMap = getTopicsForStories(ids);

  let myClapsMap = new Map<string, number>();
  let savedSet = new Set<string>();
  let followingSet = new Set<string>();

  if (viewerId) {
    const placeholders = ids.map(() => '?').join(',');
    const clapRows = db
      .prepare(`SELECT story_id, count FROM claps WHERE user_id = ? AND story_id IN (${placeholders})`)
      .all(viewerId, ...ids) as { story_id: string; count: number }[];
    myClapsMap = new Map(clapRows.map((c) => [c.story_id, c.count]));

    const savedRows = db
      .prepare(
        `SELECT DISTINCT rli.story_id
         FROM reading_list_items rli
         JOIN reading_lists rl ON rl.id = rli.list_id
         WHERE rl.user_id = ? AND rli.story_id IN (${placeholders})`
      )
      .all(viewerId, ...ids) as { story_id: string }[];
    savedSet = new Set(savedRows.map((s) => s.story_id));

    const authorIds = [...new Set(rows.map((r) => String(r.author_id)))];
    const authPlaceholders = authorIds.map(() => '?').join(',');
    const followRows = db
      .prepare(`SELECT target_user_id FROM follows WHERE follower_id = ? AND target_user_id IN (${authPlaceholders})`)
      .all(viewerId, ...authorIds) as { target_user_id: string }[];
    followingSet = new Set(followRows.map((f) => f.target_user_id));
  }

  return rows.map((r) => {
    const id = String(r.id);
    const authorId = String(r.author_id);
    return {
      id,
      slug: String(r.slug),
      title: String(r.title),
      subtitle: String(r.subtitle),
      coverImage: r.cover_image ? String(r.cover_image) : null,
      status: r.status === 'draft' ? 'draft' : 'published',
      publishedAt: r.published_at ? String(r.published_at) : null,
      updatedAt: String(r.updated_at),
      readTimeMin: Number(r.read_time_min),
      wordCount: Number(r.word_count),
      clapsCount: Number(r.claps_count),
      responsesCount: Number(r.responses_count),
      myClaps: myClapsMap.get(id) ?? 0,
      isSaved: savedSet.has(id),
      isStaffPick: Boolean(r.is_staff_pick),
      topics: topicMap.get(id) ?? [],
      author: {
        id: authorId,
        name: String(r.author_name),
        handle: String(r.author_handle),
        bio: String(r.author_bio),
        avatarColor: String(r.author_avatar_color),
        initials: String(r.author_initials),
        verified: Boolean(r.author_verified),
        followersCount: Number(r.author_followers_count),
        followingCount: Number(r.author_following_count),
        isFollowing: followingSet.has(authorId),
      },
    };
  });
}

const STORY_SELECT = `
  SELECT s.id, s.slug, s.author_id, s.title, s.subtitle, s.cover_image, s.status,
         s.is_staff_pick, s.word_count, s.read_time_min, s.claps_count, s.responses_count,
         s.published_at, s.updated_at,
         u.name AS author_name, u.handle AS author_handle, u.bio AS author_bio,
         u.avatar_color AS author_avatar_color, u.initials AS author_initials,
         u.verified AS author_verified, u.followers_count AS author_followers_count,
         u.following_count AS author_following_count
  FROM stories s
  JOIN users u ON u.id = s.author_id
`;

function getTopics(viewerId: string | null): Topic[] {
  const followed = viewerId
    ? new Set(
        (db.prepare('SELECT topic_slug FROM topic_follows WHERE user_id = ?').all(viewerId) as { topic_slug: string }[]).map(
          (r) => r.topic_slug
        )
      )
    : new Set<string>();
  const rows = db.prepare('SELECT slug, name, stories_count FROM topics ORDER BY stories_count DESC, name ASC').all() as {
    slug: string;
    name: string;
    stories_count: number;
  }[];
  return rows.map((r) => ({
    slug: r.slug,
    name: r.name,
    storiesCount: r.stories_count,
    isFollowing: followed.has(r.slug),
  }));
}

function getWhoToFollow(viewerId: string | null): UserSummary[] {
  const rows = db
    .prepare(
      `SELECT id, name, handle, bio, avatar_color, initials, verified, followers_count, following_count
       FROM users
       WHERE id != COALESCE(?, '')
       ORDER BY followers_count DESC
       LIMIT 3`
    )
    .all(viewerId) as Record<string, unknown>[];

  const followed = viewerId
    ? new Set(
        (db.prepare('SELECT target_user_id FROM follows WHERE follower_id = ?').all(viewerId) as { target_user_id: string }[]).map(
          (r) => r.target_user_id
        )
      )
    : new Set<string>();

  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    handle: String(r.handle),
    bio: String(r.bio),
    avatarColor: String(r.avatar_color),
    initials: String(r.initials),
    verified: Boolean(r.verified),
    followersCount: Number(r.followers_count),
    followingCount: Number(r.following_count),
    isFollowing: followed.has(String(r.id)),
  }));
}

function getReadingLists(userId: string | null): ReadingList[] {
  if (!userId) return [];
  const lists = db
    .prepare(
      `SELECT id, name, description, is_private, is_default, updated_at
       FROM reading_lists
       WHERE user_id = ?
       ORDER BY is_default DESC, updated_at DESC`
    )
    .all(userId) as Record<string, unknown>[];

  return lists.map((l) => {
    const id = String(l.id);
    const items = db
      .prepare(
        `SELECT s.id, s.cover_image
         FROM reading_list_items rli
         JOIN stories s ON s.id = rli.story_id
         WHERE rli.list_id = ?
         ORDER BY rli.added_at DESC`
      )
      .all(id) as { id: string; cover_image: string | null }[];
    return {
      id,
      name: String(l.name),
      description: String(l.description),
      isPrivate: Boolean(l.is_private),
      isDefault: Boolean(l.is_default),
      storiesCount: items.length,
      storyIds: items.map((i) => i.id),
      previewImages: items.map((i) => i.cover_image).filter((v): v is string => Boolean(v)).slice(0, 3),
      updatedAt: String(l.updated_at),
    };
  });
}

function getFeed(params: { tab?: string; topic?: string; cursor?: string | null; limit?: number }, viewerId: string | null) {
  const start = performance.now();
  const limit = Math.min(Math.max(Number(params.limit) || 12, 1), 30);
  const tab = params.tab || 'for-you';
  const topic = params.topic?.trim() || '';

  let rows: Record<string, unknown>[];
  if (topic) {
    rows = db
      .prepare(
        `${STORY_SELECT}
         JOIN story_topics st ON st.story_id = s.id
         WHERE s.status = 'published' AND st.topic_slug = ?
         ORDER BY s.published_at DESC, s.id DESC
         LIMIT ?`
      )
      .all(topic, limit + 1) as Record<string, unknown>[];
  } else if (tab === 'following' && viewerId) {
    rows = db
      .prepare(
        `${STORY_SELECT}
         WHERE s.status = 'published'
           AND (
             s.author_id IN (SELECT target_user_id FROM follows WHERE follower_id = ?)
             OR s.id IN (
               SELECT st.story_id FROM story_topics st
               JOIN topic_follows tf ON tf.topic_slug = st.topic_slug
               WHERE tf.user_id = ?
             )
           )
         ORDER BY s.published_at DESC, s.id DESC
         LIMIT ?`
      )
      .all(viewerId, viewerId, limit + 1) as Record<string, unknown>[];
  } else if (params.cursor) {
    rows = db
      .prepare(
        `${STORY_SELECT}
         WHERE s.status = 'published' AND s.published_at < ?
         ORDER BY s.published_at DESC, s.id DESC
         LIMIT ?`
      )
      .all(params.cursor, limit + 1) as Record<string, unknown>[];
  } else {
    rows = db
      .prepare(
        `${STORY_SELECT}
         WHERE s.status = 'published'
         ORDER BY s.published_at DESC, s.id DESC
         LIMIT ?`
      )
      .all(limit + 1) as Record<string, unknown>[];
  }

  const hasMore = rows.length > limit;
  const sliced = hasMore ? rows.slice(0, limit) : rows;
  const items = hydrateStorySummaries(sliced, viewerId);
  const nextCursor = hasMore ? items[items.length - 1]?.publishedAt ?? null : null;

  return {
    items,
    nextCursor,
    latencyMs: Number((performance.now() - start).toFixed(2)),
  };
}

function getStoryHighlights(storyId: string, viewerId: string | null): HighlightItem[] {
  const rows = db
    .prepare(
      `SELECT h.id, h.story_id, h.block_index, h.start_offset, h.end_offset,
              h.selected_text, h.note, h.is_private, h.created_at,
              u.id AS author_id, u.name AS author_name, u.handle AS author_handle,
              u.initials AS author_initials, u.avatar_color AS author_avatar_color
       FROM highlights h
       JOIN users u ON u.id = h.user_id
       WHERE h.story_id = ? AND (h.is_private = 0 OR h.user_id = COALESCE(?, ''))
       ORDER BY h.block_index ASC, h.start_offset ASC, h.created_at ASC`
    )
    .all(storyId, viewerId) as Record<string, unknown>[];

  return rows.map((r) => ({
    id: String(r.id),
    storyId: String(r.story_id),
    blockIndex: Number(r.block_index),
    startOffset: Number(r.start_offset),
    endOffset: Number(r.end_offset),
    selectedText: String(r.selected_text),
    note: String(r.note),
    isPrivate: Boolean(r.is_private),
    createdAt: String(r.created_at),
    author: {
      id: String(r.author_id),
      name: String(r.author_name),
      handle: String(r.author_handle),
      initials: String(r.author_initials),
      avatarColor: String(r.author_avatar_color),
    },
  }));
}

function getStoryDetail(slugOrId: string, viewerId: string | null): StoryDetail {
  const row = db
    .prepare(
      `${STORY_SELECT}
       , s.blocks_json
       WHERE s.slug = ? OR s.id = ?
       LIMIT 1`
    )
    .get(slugOrId, slugOrId) as Record<string, unknown> | undefined;

  if (!row) throw new Error('Story not found.');
  if (row.status === 'draft' && String(row.author_id) !== viewerId) {
    throw new Error('This draft is private.');
  }

  const summary = hydrateStorySummaries([row], viewerId)[0];
  let blocks: StoryBlock[] = [];
  try {
    blocks = JSON.parse(String(row.blocks_json)) as StoryBlock[];
  } catch {
    blocks = [];
  }

  const savedListIds = viewerId
    ? (
        db
          .prepare(
            `SELECT rli.list_id FROM reading_list_items rli
             JOIN reading_lists rl ON rl.id = rli.list_id
             WHERE rl.user_id = ? AND rli.story_id = ?`
          )
          .all(viewerId, summary.id) as { list_id: string }[]
      ).map((r) => r.list_id)
    : [];

  return {
    ...summary,
    blocks,
    highlights: getStoryHighlights(summary.id, viewerId),
    savedListIds,
  };
}

function recalcTopicCounts(): void {
  db.exec(`
    UPDATE topics SET stories_count = (
      SELECT COUNT(*) FROM story_topics st
      JOIN stories s ON s.id = st.story_id
      WHERE st.topic_slug = topics.slug AND s.status = 'published'
    );
  `);
}

function sanitizeBlocks(raw: unknown): StoryBlock[] {
  if (!Array.isArray(raw)) return [];
  const allowedTypes = new Set(['paragraph', 'heading', 'subheading', 'quote', 'code', 'divider', 'image']);
  return raw.slice(0, 120).map((item, idx) => {
    const obj = (item ?? {}) as Record<string, unknown>;
    const type = allowedTypes.has(String(obj.type)) ? (String(obj.type) as StoryBlock['type']) : 'paragraph';
    const url = type === 'image' ? safeUrl(obj.url) ?? undefined : undefined;
    return {
      id: typeof obj.id === 'string' && obj.id ? obj.id.slice(0, 48) : `blk_${idx}_${Date.now()}`,
      type,
      text: typeof obj.text === 'string' ? obj.text.slice(0, 12000) : '',
      caption: typeof obj.caption === 'string' ? obj.caption.slice(0, 300) : undefined,
      language: typeof obj.language === 'string' ? obj.language.slice(0, 24) : undefined,
      url,
    };
  });
}

export function dispatchRpc(req: RpcRequest, broadcast: BroadcastFn): RpcResponse {
  const start = performance.now();
  const params = req.params ?? {};
  const viewer = getUserFromToken(req.token);
  const viewerId = viewer?.id ?? null;

  try {
    let data: unknown;

    switch (req.method) {
      case 'app.bootstrap': {
        const staffRows = db
          .prepare(`${STORY_SELECT} WHERE s.status = 'published' AND s.is_staff_pick = 1 ORDER BY s.published_at DESC LIMIT 3`)
          .all() as Record<string, unknown>[];
        const journalMode = String(db.pragma('journal_mode', { simple: true }));
        const storiesIndexed = (db.prepare('SELECT COUNT(*) AS c FROM stories_fts').get() as { c: number }).c;
        const usersCount = (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c;
        const highlightsCount = (db.prepare('SELECT COUNT(*) AS c FROM highlights').get() as { c: number }).c;

        const payload: BootstrapPayload = {
          user: viewer,
          topics: getTopics(viewerId),
          staffPicks: hydrateStorySummaries(staffRows, viewerId),
          whoToFollow: getWhoToFollow(viewerId),
          readingLists: getReadingLists(viewerId),
          feed: getFeed({ tab: 'for-you', limit: 15 }, viewerId),
          engineStats: {
            journalMode,
            ftsEnabled: true,
            storiesIndexed,
            usersCount,
            highlightsCount,
          },
        };
        data = payload;
        break;
      }

      case 'auth.demo': {
        const demoRow = db.prepare('SELECT id FROM users WHERE id = ?').get('u_demo') as { id: string } | undefined;
        if (!demoRow) throw new Error('Demo profile unavailable.');
        const token = createSessionToken(demoRow.id);
        const user = getUserFromToken(token);
        data = { token, user, readingLists: getReadingLists(demoRow.id) };
        break;
      }

      case 'auth.register': {
        const name = String(params.name ?? '').trim();
        const email = String(params.email ?? '').trim().toLowerCase();
        const password = String(params.password ?? '');
        if (name.length < 2 || name.length > 60) throw new Error('Name must be between 2 and 60 characters.');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address.');
        if (password.length < 6) throw new Error('Password must be at least 6 characters.');

        const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
        if (exists) throw new Error('An account with that email already exists.');

        const id = `u_${crypto.randomUUID().slice(0, 12)}`;
        const baseHandle = name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 18) || 'writer';
        const handle = `${baseHandle}${crypto.randomBytes(2).toString('hex')}`;
        const colors = ['#1A8917', '#2C3E50', '#6C4A32', '#1F5E5B', '#4A4E69', '#7F5539'];
        const avatarColor = colors[Math.floor(Math.random() * colors.length)];

        db.transaction(() => {
          db.prepare(
            `INSERT INTO users (id, name, handle, email, password_hash, bio, avatar_color, initials, verified, followers_count, following_count)
             VALUES (?, ?, ?, ?, ?, '', ?, ?, 0, 0, 0)`
          ).run(id, name, handle, email, hashPassword(password), avatarColor, getInitials(name));
          db.prepare(
            `INSERT INTO reading_lists (id, user_id, name, description, is_private, is_default)
             VALUES (?, ?, 'Reading list', 'Your saved stories.', 1, 1)`
          ).run(`list_${crypto.randomUUID().slice(0, 10)}`, id);
        })();

        const token = createSessionToken(id);
        data = { token, user: getUserFromToken(token), readingLists: getReadingLists(id) };
        break;
      }

      case 'auth.login': {
        const email = String(params.email ?? '').trim().toLowerCase();
        const password = String(params.password ?? '');
        const row = db
          .prepare('SELECT id, password_hash FROM users WHERE email = ?')
          .get(email) as { id: string; password_hash: string } | undefined;
        if (!row || !verifyPassword(password, row.password_hash)) {
          throw new Error('Incorrect email or password.');
        }
        const token = createSessionToken(row.id);
        data = { token, user: getUserFromToken(token), readingLists: getReadingLists(row.id) };
        break;
      }

      case 'auth.logout': {
        if (req.token) {
          db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(req.token));
        }
        data = { ok: true };
        break;
      }

      case 'users.updateProfile': {
        const user = requireUser(req.token);
        const name = String(params.name ?? user.name).trim().slice(0, 60);
        const bio = String(params.bio ?? user.bio).trim().slice(0, 220);
        const theme = params.theme === 'dark' ? 'dark' : params.theme === 'light' ? 'light' : user.theme;
        if (name.length < 2) throw new Error('Display name is too short.');
        db.prepare('UPDATE users SET name = ?, initials = ?, bio = ?, theme = ? WHERE id = ?').run(
          name,
          getInitials(name),
          bio,
          theme,
          user.id
        );
        const updatedIds = db.prepare('SELECT id FROM stories WHERE author_id = ?').all(user.id) as { id: string }[];
        for (const s of updatedIds) syncStoryFts(s.id);
        data = getUserFromToken(req.token);
        break;
      }

      case 'users.profile': {
        const handle = String(params.handle ?? '').trim();
        const row = db
          .prepare(
            `SELECT id, name, handle, bio, avatar_color, initials, verified, followers_count, following_count
             FROM users WHERE handle = ? OR id = ? LIMIT 1`
          )
          .get(handle, handle) as Record<string, unknown> | undefined;
        if (!row) throw new Error('Profile not found.');
        const profileId = String(row.id);
        const isFollowing = viewerId
          ? Boolean(
              db
                .prepare('SELECT 1 FROM follows WHERE follower_id = ? AND target_user_id = ?')
                .get(viewerId, profileId)
            )
          : false;
        const storyRows = db
          .prepare(`${STORY_SELECT} WHERE s.author_id = ? AND s.status = 'published' ORDER BY s.published_at DESC`)
          .all(profileId) as Record<string, unknown>[];
        const publicLists = db
          .prepare(
            `SELECT id, name, description, is_private, is_default, updated_at
             FROM reading_lists
             WHERE user_id = ? AND (is_private = 0 OR user_id = COALESCE(?, ''))
             ORDER BY is_default DESC, updated_at DESC`
          )
          .all(profileId, viewerId) as Record<string, unknown>[];

        data = {
          user: {
            id: profileId,
            name: String(row.name),
            handle: String(row.handle),
            bio: String(row.bio),
            avatarColor: String(row.avatar_color),
            initials: String(row.initials),
            verified: Boolean(row.verified),
            followersCount: Number(row.followers_count),
            followingCount: Number(row.following_count),
            isFollowing,
          },
          stories: hydrateStorySummaries(storyRows, viewerId),
          lists: publicLists.map((l) => {
            const items = db
              .prepare(
                `SELECT s.id, s.cover_image FROM reading_list_items rli
                 JOIN stories s ON s.id = rli.story_id WHERE rli.list_id = ?`
              )
              .all(String(l.id)) as { id: string; cover_image: string | null }[];
            return {
              id: String(l.id),
              name: String(l.name),
              description: String(l.description),
              isPrivate: Boolean(l.is_private),
              isDefault: Boolean(l.is_default),
              storiesCount: items.length,
              storyIds: items.map((i) => i.id),
              previewImages: items.map((i) => i.cover_image).filter((v): v is string => Boolean(v)).slice(0, 3),
              updatedAt: String(l.updated_at),
            };
          }),
        };
        break;
      }

      case 'stories.feed': {
        data = getFeed(
          {
            tab: typeof params.tab === 'string' ? params.tab : 'for-you',
            topic: typeof params.topic === 'string' ? params.topic : '',
            cursor: typeof params.cursor === 'string' ? params.cursor : null,
            limit: Number(params.limit) || 12,
          },
          viewerId
        );
        break;
      }

      case 'stories.search': {
        const rawQuery = String(params.query ?? '').trim();
        if (!rawQuery) {
          data = { stories: [], users: [], topics: [], latencyMs: 0 };
          break;
        }
        const ftsQuery = rawQuery
          .replace(/[^a-zA-Z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter(Boolean)
          .map((t) => `${t}*`)
          .join(' ');

        let storyRows: Record<string, unknown>[] = [];
        if (ftsQuery) {
          storyRows = db
            .prepare(
              `${STORY_SELECT}
               JOIN stories_fts fts ON fts.story_id = s.id
               WHERE stories_fts MATCH ? AND s.status = 'published'
               ORDER BY rank
               LIMIT 15`
            )
            .all(ftsQuery) as Record<string, unknown>[];
        }

        const likePattern = `%${rawQuery}%`;
        const userRows = db
          .prepare(
            `SELECT id, name, handle, bio, avatar_color, initials, verified, followers_count, following_count
             FROM users
             WHERE name LIKE ? OR handle LIKE ? OR bio LIKE ?
             ORDER BY followers_count DESC
             LIMIT 6`
          )
          .all(likePattern, likePattern, likePattern) as Record<string, unknown>[];

        const topicRows = db
          .prepare('SELECT slug, name, stories_count FROM topics WHERE name LIKE ? OR slug LIKE ? LIMIT 6')
          .all(likePattern, likePattern) as { slug: string; name: string; stories_count: number }[];

        data = {
          stories: hydrateStorySummaries(storyRows, viewerId),
          users: userRows.map((u) => ({
            id: String(u.id),
            name: String(u.name),
            handle: String(u.handle),
            bio: String(u.bio),
            avatarColor: String(u.avatar_color),
            initials: String(u.initials),
            verified: Boolean(u.verified),
            followersCount: Number(u.followers_count),
            followingCount: Number(u.following_count),
          })),
          topics: topicRows.map((t) => ({ slug: t.slug, name: t.name, storiesCount: t.stories_count })),
          latencyMs: Number((performance.now() - start).toFixed(2)),
        };
        break;
      }

      case 'stories.get': {
        const slugOrId = String(params.slug ?? params.id ?? '').trim();
        data = getStoryDetail(slugOrId, viewerId);
        break;
      }

      case 'stories.mine': {
        const user = requireUser(req.token);
        const rows = db
          .prepare(`${STORY_SELECT} WHERE s.author_id = ? ORDER BY s.updated_at DESC`)
          .all(user.id) as Record<string, unknown>[];
        data = hydrateStorySummaries(rows, user.id);
        break;
      }

      case 'stories.save': {
        const user = requireUser(req.token);
        const id = typeof params.id === 'string' && params.id ? params.id : `s_${crypto.randomUUID().slice(0, 12)}`;
        const title = String(params.title ?? 'Untitled story').trim().slice(0, 160) || 'Untitled story';
        const subtitle = String(params.subtitle ?? '').trim().slice(0, 300);
        const blocks = sanitizeBlocks(params.blocks);
        const coverImage = safeUrl(params.coverImage);
        const status: 'draft' | 'published' = params.status === 'published' ? 'published' : 'draft';
        const topicSlugs = Array.isArray(params.topics)
          ? [...new Set(params.topics.map((t) => String(t).trim().toLowerCase()).filter(Boolean))].slice(0, 5)
          : [];

        const existing = db.prepare('SELECT id, author_id, slug, published_at FROM stories WHERE id = ?').get(id) as
          | { id: string; author_id: string; slug: string; published_at: string | null }
          | undefined;
        if (existing && existing.author_id !== user.id) {
          throw new Error('You do not have permission to edit this story.');
        }

        const plainText = blocksToPlainText(blocks);
        const wordCount = computeWordCount(title, subtitle, blocks);
        const readTime = computeReadTime(wordCount);
        const now = new Date().toISOString();
        const slug = existing?.slug ?? makeSlug(title);
        const publishedAt = status === 'published' ? existing?.published_at ?? now : existing?.published_at ?? null;

        db.transaction(() => {
          if (existing) {
            db.prepare(
              `UPDATE stories
               SET title = ?, subtitle = ?, blocks_json = ?, plain_text = ?, cover_image = ?,
                   status = ?, word_count = ?, read_time_min = ?, published_at = ?, updated_at = ?
               WHERE id = ? AND author_id = ?`
            ).run(
              title, subtitle, JSON.stringify(blocks), plainText, coverImage,
              status, wordCount, readTime, publishedAt, now, id, user.id
            );
          } else {
            db.prepare(
              `INSERT INTO stories (id, slug, author_id, title, subtitle, blocks_json, plain_text,
                                    cover_image, status, word_count, read_time_min, published_at, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            ).run(
              id, slug, user.id, title, subtitle, JSON.stringify(blocks), plainText,
              coverImage, status, wordCount, readTime, publishedAt, now, now
            );
          }

          db.prepare('DELETE FROM story_topics WHERE story_id = ?').run(id);
          for (const tSlug of topicSlugs) {
            const safeSlug = tSlug.replace(/[^a-z0-9-]/g, '');
            if (!safeSlug) continue;
            const pretty = safeSlug
              .split('-')
              .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
              .join(' ');
            db.prepare('INSERT OR IGNORE INTO topics (slug, name, stories_count) VALUES (?, ?, 0)').run(safeSlug, pretty);
            db.prepare('INSERT OR IGNORE INTO story_topics (story_id, topic_slug) VALUES (?, ?)').run(id, safeSlug);
          }

          syncStoryFts(id);
          recalcTopicCounts();
        })();

        const detail = getStoryDetail(id, user.id);
        if (status === 'published') {
          broadcast({ event: 'story_published', payload: { story: detail } });
        }
        data = detail;
        break;
      }

      case 'stories.delete': {
        const user = requireUser(req.token);
        const id = String(params.id ?? '');
        const existing = db.prepare('SELECT author_id FROM stories WHERE id = ?').get(id) as
          | { author_id: string }
          | undefined;
        if (!existing) throw new Error('Story not found.');
        if (existing.author_id !== user.id) throw new Error('You can only delete your own stories.');
        db.transaction(() => {
          db.prepare('DELETE FROM stories WHERE id = ?').run(id);
          db.prepare('DELETE FROM stories_fts WHERE story_id = ?').run(id);
          recalcTopicCounts();
        })();
        data = { deleted: true, id };
        break;
      }

      case 'claps.add': {
        const user = requireUser(req.token);
        const storyId = String(params.storyId ?? '');
        const delta = Math.min(Math.max(Math.round(Number(params.delta) || 1), 1), 10);

        const result = db.transaction(() => {
          const story = db.prepare('SELECT id, claps_count FROM stories WHERE id = ?').get(storyId) as
            | { id: string; claps_count: number }
            | undefined;
          if (!story) throw new Error('Story not found.');

          const current = (
            db.prepare('SELECT count FROM claps WHERE user_id = ? AND story_id = ?').get(user.id, storyId) as
              | { count: number }
              | undefined
          )?.count ?? 0;

          const nextMyClaps = Math.min(50, current + delta);
          const applied = nextMyClaps - current;
          if (applied > 0) {
            db.prepare(
              `INSERT INTO claps (user_id, story_id, count, updated_at) VALUES (?, ?, ?, datetime('now'))
               ON CONFLICT(user_id, story_id) DO UPDATE SET count = excluded.count, updated_at = datetime('now')`
            ).run(user.id, storyId, nextMyClaps);
            db.prepare('UPDATE stories SET claps_count = claps_count + ? WHERE id = ?').run(applied, storyId);
          }

          return { storyId, myClaps: nextMyClaps, clapsCount: story.claps_count + applied };
        })();

        broadcast({ event: 'clap_updated', payload: { storyId, clapsCount: result.clapsCount } });
        data = result;
        break;
      }

      case 'highlights.create': {
        const user = requireUser(req.token);
        const storyId = String(params.storyId ?? '');
        const blockIndex = Math.max(0, Math.round(Number(params.blockIndex) || 0));
        const startOffset = Math.max(0, Math.round(Number(params.startOffset) || 0));
        const endOffset = Math.max(startOffset + 1, Math.round(Number(params.endOffset) || 1));
        const selectedText = String(params.selectedText ?? '').trim().slice(0, 600);
        const note = String(params.note ?? '').trim().slice(0, 600);
        const isPrivate = Boolean(params.isPrivate);
        if (!selectedText) throw new Error('Select text to highlight.');

        const exists = db.prepare('SELECT id FROM stories WHERE id = ?').get(storyId);
        if (!exists) throw new Error('Story not found.');

        const id = `h_${crypto.randomUUID().slice(0, 12)}`;
        db.prepare(
          `INSERT INTO highlights (id, story_id, user_id, block_index, start_offset, end_offset, selected_text, note, is_private)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(id, storyId, user.id, blockIndex, startOffset, endOffset, selectedText, note, isPrivate ? 1 : 0);

        const item: HighlightItem = {
          id,
          storyId,
          blockIndex,
          startOffset,
          endOffset,
          selectedText,
          note,
          isPrivate,
          createdAt: new Date().toISOString(),
          author: {
            id: user.id,
            name: user.name,
            handle: user.handle,
            initials: user.initials,
            avatarColor: user.avatarColor,
          },
        };
        if (!isPrivate) {
          broadcast({ event: 'highlight_updated', payload: { storyId, action: 'create', highlight: item } });
        }
        data = item;
        break;
      }

      case 'highlights.delete': {
        const user = requireUser(req.token);
        const id = String(params.id ?? '');
        const row = db.prepare('SELECT user_id, story_id, is_private FROM highlights WHERE id = ?').get(id) as
          | { user_id: string; story_id: string; is_private: number }
          | undefined;
        if (!row) throw new Error('Highlight not found.');
        if (row.user_id !== user.id) throw new Error('You can only delete your own highlights.');
        db.prepare('DELETE FROM highlights WHERE id = ?').run(id);
        if (!row.is_private) {
          broadcast({ event: 'highlight_updated', payload: { storyId: row.story_id, action: 'delete', id } });
        }
        data = { deleted: true, id };
        break;
      }

      case 'highlights.mine': {
        const user = requireUser(req.token);
        const rows = db
          .prepare(
            `SELECT h.id, h.story_id, h.block_index, h.start_offset, h.end_offset,
                    h.selected_text, h.note, h.is_private, h.created_at,
                    s.title AS story_title, s.slug AS story_slug
             FROM highlights h
             JOIN stories s ON s.id = h.story_id
             WHERE h.user_id = ?
             ORDER BY h.created_at DESC`
          )
          .all(user.id) as Record<string, unknown>[];

        data = rows.map((r) => ({
          id: String(r.id),
          storyId: String(r.story_id),
          blockIndex: Number(r.block_index),
          startOffset: Number(r.start_offset),
          endOffset: Number(r.end_offset),
          selectedText: String(r.selected_text),
          note: String(r.note),
          isPrivate: Boolean(r.is_private),
          createdAt: String(r.created_at),
          storyTitle: String(r.story_title),
          storySlug: String(r.story_slug),
          author: {
            id: user.id,
            name: user.name,
            handle: user.handle,
            initials: user.initials,
            avatarColor: user.avatarColor,
          },
        }));
        break;
      }

      case 'responses.list': {
        const storyId = String(params.storyId ?? '');
        const rows = db
          .prepare(
            `SELECT r.id, r.story_id, r.parent_id, r.body, r.claps_count, r.created_at,
                    u.id AS author_id, u.name AS author_name, u.handle AS author_handle,
                    u.initials AS author_initials, u.avatar_color AS author_avatar_color, u.verified AS author_verified
             FROM responses r
             JOIN users u ON u.id = r.user_id
             WHERE r.story_id = ?
             ORDER BY r.created_at ASC`
          )
          .all(storyId) as Record<string, unknown>[];

        data = rows.map((r) => ({
          id: String(r.id),
          storyId: String(r.story_id),
          parentId: r.parent_id ? String(r.parent_id) : null,
          body: String(r.body),
          clapsCount: Number(r.claps_count),
          createdAt: String(r.created_at),
          author: {
            id: String(r.author_id),
            name: String(r.author_name),
            handle: String(r.author_handle),
            initials: String(r.author_initials),
            avatarColor: String(r.author_avatar_color),
            verified: Boolean(r.author_verified),
          },
        })) as ResponseItem[];
        break;
      }

      case 'responses.create': {
        const user = requireUser(req.token);
        const storyId = String(params.storyId ?? '');
        const parentId = typeof params.parentId === 'string' && params.parentId ? params.parentId : null;
        const body = String(params.body ?? '').trim().slice(0, 2000);
        if (!body) throw new Error('Write a response before posting.');

        const id = `r_${crypto.randomUUID().slice(0, 12)}`;
        const createdAt = new Date().toISOString();

        const responsesCount = db.transaction(() => {
          const exists = db.prepare('SELECT id FROM stories WHERE id = ?').get(storyId);
          if (!exists) throw new Error('Story not found.');
          db.prepare(
            `INSERT INTO responses (id, story_id, user_id, parent_id, body, claps_count, created_at)
             VALUES (?, ?, ?, ?, ?, 0, ?)`
          ).run(id, storyId, user.id, parentId, body, createdAt);
          db.prepare('UPDATE stories SET responses_count = responses_count + 1 WHERE id = ?').run(storyId);
          return (db.prepare('SELECT responses_count FROM stories WHERE id = ?').get(storyId) as { responses_count: number }).responses_count;
        })();

        const responseItem: ResponseItem = {
          id,
          storyId,
          parentId,
          body,
          clapsCount: 0,
          createdAt,
          author: {
            id: user.id,
            name: user.name,
            handle: user.handle,
            initials: user.initials,
            avatarColor: user.avatarColor,
            verified: user.verified,
          },
        };
        broadcast({ event: 'response_added', payload: { storyId, response: responseItem, responsesCount } });
        data = { response: responseItem, responsesCount };
        break;
      }

      case 'responses.clap': {
        requireUser(req.token);
        const id = String(params.id ?? '');
        db.prepare('UPDATE responses SET claps_count = claps_count + 1 WHERE id = ?').run(id);
        const row = db.prepare('SELECT claps_count FROM responses WHERE id = ?').get(id) as { claps_count: number } | undefined;
        data = { id, clapsCount: row?.claps_count ?? 0 };
        break;
      }

      case 'follows.toggleUser': {
        const user = requireUser(req.token);
        const targetId = String(params.userId ?? '');
        if (targetId === user.id) throw new Error('You cannot follow yourself.');
        const exists = db.prepare('SELECT 1 FROM users WHERE id = ?').get(targetId);
        if (!exists) throw new Error('Author not found.');

        const result = db.transaction(() => {
          const already = db
            .prepare('SELECT 1 FROM follows WHERE follower_id = ? AND target_user_id = ?')
            .get(user.id, targetId);
          if (already) {
            db.prepare('DELETE FROM follows WHERE follower_id = ? AND target_user_id = ?').run(user.id, targetId);
            db.prepare('UPDATE users SET followers_count = MAX(0, followers_count - 1) WHERE id = ?').run(targetId);
            db.prepare('UPDATE users SET following_count = MAX(0, following_count - 1) WHERE id = ?').run(user.id);
          } else {
            db.prepare('INSERT INTO follows (follower_id, target_user_id) VALUES (?, ?)').run(user.id, targetId);
            db.prepare('UPDATE users SET followers_count = followers_count + 1 WHERE id = ?').run(targetId);
            db.prepare('UPDATE users SET following_count = following_count + 1 WHERE id = ?').run(user.id);
          }
          const followersCount = (
            db.prepare('SELECT followers_count FROM users WHERE id = ?').get(targetId) as { followers_count: number }
          ).followers_count;
          return { targetId, isFollowing: !already, followersCount };
        })();

        broadcast({ event: 'follow_updated', payload: result });
        data = result;
        break;
      }

      case 'follows.toggleTopic': {
        const user = requireUser(req.token);
        const slug = String(params.slug ?? '').trim();
        const already = db.prepare('SELECT 1 FROM topic_follows WHERE user_id = ? AND topic_slug = ?').get(user.id, slug);
        if (already) {
          db.prepare('DELETE FROM topic_follows WHERE user_id = ? AND topic_slug = ?').run(user.id, slug);
        } else {
          db.prepare('INSERT INTO topic_follows (user_id, topic_slug) VALUES (?, ?)').run(user.id, slug);
        }
        data = { slug, isFollowing: !already };
        break;
      }

      case 'lists.all': {
        const user = requireUser(req.token);
        data = getReadingLists(user.id);
        break;
      }

      case 'lists.create': {
        const user = requireUser(req.token);
        const name = String(params.name ?? '').trim().slice(0, 60);
        const description = String(params.description ?? '').trim().slice(0, 200);
        const isPrivate = Boolean(params.isPrivate);
        if (!name) throw new Error('List name is required.');
        const id = `list_${crypto.randomUUID().slice(0, 10)}`;
        db.prepare(
          `INSERT INTO reading_lists (id, user_id, name, description, is_private, is_default)
           VALUES (?, ?, ?, ?, ?, 0)`
        ).run(id, user.id, name, description, isPrivate ? 1 : 0);
        data = getReadingLists(user.id);
        break;
      }

      case 'lists.delete': {
        const user = requireUser(req.token);
        const id = String(params.id ?? '');
        const row = db.prepare('SELECT user_id, is_default FROM reading_lists WHERE id = ?').get(id) as
          | { user_id: string; is_default: number }
          | undefined;
        if (!row || row.user_id !== user.id) throw new Error('List not found.');
        if (row.is_default) throw new Error('The default Reading list cannot be deleted.');
        db.prepare('DELETE FROM reading_lists WHERE id = ?').run(id);
        data = getReadingLists(user.id);
        break;
      }

      case 'lists.toggleItem': {
        const user = requireUser(req.token);
        const storyId = String(params.storyId ?? '');
        let listId = String(params.listId ?? '');
        if (!listId) {
          const def = db
            .prepare('SELECT id FROM reading_lists WHERE user_id = ? AND is_default = 1 LIMIT 1')
            .get(user.id) as { id: string } | undefined;
          if (!def) throw new Error('Reading list not found.');
          listId = def.id;
        }
        const owns = db.prepare('SELECT user_id FROM reading_lists WHERE id = ?').get(listId) as
          | { user_id: string }
          | undefined;
        if (!owns || owns.user_id !== user.id) throw new Error('List not found.');

        const exists = db.prepare('SELECT 1 FROM reading_list_items WHERE list_id = ? AND story_id = ?').get(listId, storyId);
        if (exists) {
          db.prepare('DELETE FROM reading_list_items WHERE list_id = ? AND story_id = ?').run(listId, storyId);
        } else {
          db.prepare('INSERT INTO reading_list_items (list_id, story_id) VALUES (?, ?)').run(listId, storyId);
        }
        db.prepare(`UPDATE reading_lists SET updated_at = datetime('now') WHERE id = ?`).run(listId);

        const lists = getReadingLists(user.id);
        const isSaved = lists.some((l) => l.storyIds.includes(storyId));
        data = { lists, isSaved, savedListIds: lists.filter((l) => l.storyIds.includes(storyId)).map((l) => l.id) };
        break;
      }

      case 'lists.stories': {
        const user = requireUser(req.token);
        const listId = String(params.listId ?? '');
        const owns = db.prepare('SELECT user_id FROM reading_lists WHERE id = ?').get(listId) as
          | { user_id: string }
          | undefined;
        if (!owns || owns.user_id !== user.id) throw new Error('List not found.');
        const rows = db
          .prepare(
            `${STORY_SELECT}
             JOIN reading_list_items rli ON rli.story_id = s.id
             WHERE rli.list_id = ?
             ORDER BY rli.added_at DESC`
          )
          .all(listId) as Record<string, unknown>[];
        data = hydrateStorySummaries(rows, user.id);
        break;
      }

      default:
        throw new Error(`Unknown RPC method: ${req.method}`);
    }

    return {
      id: req.id,
      ok: true,
      data,
      ms: Number((performance.now() - start).toFixed(2)),
    };
  } catch (err) {
    return {
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : 'Request failed.',
      ms: Number((performance.now() - start).toFixed(2)),
    };
  }
}
