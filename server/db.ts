import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { StoryBlock } from '../shared/types.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'medium.sqlite');
export const db = new Database(DB_PATH);

// High-performance SQLite pragmas (mirrored verbatim in the Rust companion backend)
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('cache_size = -64000'); // 64 MB page cache
db.pragma('temp_store = MEMORY');
db.pragma('mmap_size = 268435456'); // 256 MB memory-mapped reads
db.pragma('busy_timeout = 5000');
db.pragma('foreign_keys = ON');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSessionToken(userId: string): string {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString();
  db.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)'
  ).run(id, userId, tokenHash, expiresAt);
  return rawToken;
}

export function blocksToPlainText(blocks: StoryBlock[]): string {
  return blocks
    .filter((b) => b.type !== 'divider')
    .map((b) => [b.text, b.caption ?? ''].join(' ').trim())
    .filter(Boolean)
    .join('\n');
}

export function computeWordCount(title: string, subtitle: string, blocks: StoryBlock[]): number {
  const text = `${title} ${subtitle} ${blocksToPlainText(blocks)}`.trim();
  if (!text) return 0;
  return text.split(/\s+/).length;
}

export function computeReadTime(words: number): number {
  return Math.max(1, Math.round(words / 220));
}

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      handle TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      avatar_color TEXT NOT NULL DEFAULT '#1A8917',
      initials TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 0,
      theme TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark')),
      followers_count INTEGER NOT NULL DEFAULT 0,
      following_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS topics (
      slug TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      stories_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS stories (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      author_id TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      blocks_json TEXT NOT NULL,
      plain_text TEXT NOT NULL DEFAULT '',
      cover_image TEXT,
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
      is_staff_pick INTEGER NOT NULL DEFAULT 0,
      word_count INTEGER NOT NULL DEFAULT 0,
      read_time_min INTEGER NOT NULL DEFAULT 1,
      claps_count INTEGER NOT NULL DEFAULT 0,
      responses_count INTEGER NOT NULL DEFAULT 0,
      published_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS story_topics (
      story_id TEXT NOT NULL,
      topic_slug TEXT NOT NULL,
      PRIMARY KEY (story_id, topic_slug),
      FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
      FOREIGN KEY (topic_slug) REFERENCES topics(slug) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS follows (
      follower_id TEXT NOT NULL,
      target_user_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (follower_id, target_user_id),
      FOREIGN KEY (follower_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS topic_follows (
      user_id TEXT NOT NULL,
      topic_slug TEXT NOT NULL,
      PRIMARY KEY (user_id, topic_slug),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (topic_slug) REFERENCES topics(slug) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS claps (
      user_id TEXT NOT NULL,
      story_id TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0 AND count <= 50),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, story_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS highlights (
      id TEXT PRIMARY KEY,
      story_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      block_index INTEGER NOT NULL,
      start_offset INTEGER NOT NULL,
      end_offset INTEGER NOT NULL,
      selected_text TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      is_private INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS responses (
      id TEXT PRIMARY KEY,
      story_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      parent_id TEXT,
      body TEXT NOT NULL,
      claps_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (parent_id) REFERENCES responses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reading_lists (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_private INTEGER NOT NULL DEFAULT 0,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reading_list_items (
      list_id TEXT NOT NULL,
      story_id TEXT NOT NULL,
      added_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (list_id, story_id),
      FOREIGN KEY (list_id) REFERENCES reading_lists(id) ON DELETE CASCADE,
      FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE
    );

    -- Composite indexes for single-pass feed, profile, and engagement lookups
    CREATE INDEX IF NOT EXISTS idx_stories_feed ON stories(status, published_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_stories_author ON stories(author_id, status, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_stories_staff ON stories(is_staff_pick, status, published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_story_topics_slug ON story_topics(topic_slug, story_id);
    CREATE INDEX IF NOT EXISTS idx_highlights_story ON highlights(story_id, block_index, start_offset);
    CREATE INDEX IF NOT EXISTS idx_responses_story ON responses(story_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_follows_target ON follows(target_user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_hash ON sessions(token_hash);

    -- FTS5 virtual table for instant full-text search (<5ms)
    CREATE VIRTUAL TABLE IF NOT EXISTS stories_fts USING fts5(
      story_id UNINDEXED,
      title,
      subtitle,
      plain_text,
      author_name,
      tokenize = 'porter unicode61'
    );
  `);
}

export function syncStoryFts(storyId: string): void {
  const row = db
    .prepare(
      `SELECT s.id, s.title, s.subtitle, s.plain_text, s.status, u.name AS author_name
       FROM stories s JOIN users u ON u.id = s.author_id
       WHERE s.id = ?`
    )
    .get(storyId) as
    | { id: string; title: string; subtitle: string; plain_text: string; status: string; author_name: string }
    | undefined;

  db.prepare('DELETE FROM stories_fts WHERE story_id = ?').run(storyId);
  if (row && row.status === 'published') {
    db.prepare(
      'INSERT INTO stories_fts (story_id, title, subtitle, plain_text, author_name) VALUES (?, ?, ?, ?, ?)'
    ).run(row.id, row.title, row.subtitle, row.plain_text, row.author_name);
  }
}

function seedIfEmpty(): void {
  const count = (db.prepare('SELECT COUNT(*) AS c FROM stories').get() as { c: number }).c;
  if (count > 0) return;

  const demoPasswordHash = hashPassword(crypto.randomBytes(24).toString('hex'));

  const seedTx = db.transaction(() => {
    const insertUser = db.prepare(`
      INSERT INTO users (id, name, handle, email, password_hash, bio, avatar_color, initials, verified, followers_count, following_count)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const users = [
      {
        id: 'u_demo',
        name: 'Saransh Verma',
        handle: 'saransh',
        email: 'reader@example.com',
        bio: 'Building fast, calm software with Rust, SQLite, and Compose Multiplatform.',
        color: '#1A8917',
        initials: 'SV',
        verified: 1,
        followers: 428,
        following: 4,
      },
      {
        id: 'u_elena',
        name: 'Elena Rostova',
        handle: 'erostova',
        email: 'elena@editorial.example',
        bio: 'Principal systems engineer writing about Rust, async runtimes, and memory-mapped databases.',
        color: '#2C3E50',
        initials: 'ER',
        verified: 1,
        followers: 14200,
        following: 84,
      },
      {
        id: 'u_marcus',
        name: 'Marcus Halstead',
        handle: 'mhalstead',
        email: 'marcus@editorial.example',
        bio: 'Typographer and book designer. Obsessed with reading rhythm, line length, and quiet interfaces.',
        color: '#6C4A32',
        initials: 'MH',
        verified: 1,
        followers: 9840,
        following: 112,
      },
      {
        id: 'u_priya',
        name: 'Priya Nair',
        handle: 'priyanair',
        email: 'priya@editorial.example',
        bio: 'Staff mobile architect shipping Compose Multiplatform apps to iOS, Android, and the web.',
        color: '#1F5E5B',
        initials: 'PN',
        verified: 1,
        followers: 7310,
        following: 61,
      },
      {
        id: 'u_david',
        name: 'David Okafor',
        handle: 'dokafor',
        email: 'david@editorial.example',
        bio: 'Essayist covering slow technology, digital libraries, and local-first software.',
        color: '#4A4E69',
        initials: 'DO',
        verified: 0,
        followers: 5120,
        following: 138,
      },
      {
        id: 'u_claire',
        name: 'Claire Lindqvist',
        handle: 'clindqvist',
        email: 'claire@editorial.example',
        bio: 'Independent researcher and writer exploring attention, notebooks, and clear thinking.',
        color: '#7F5539',
        initials: 'CL',
        verified: 1,
        followers: 11650,
        following: 49,
      },
    ];

    for (const u of users) {
      insertUser.run(
        u.id, u.name, u.handle, u.email, demoPasswordHash, u.bio, u.color, u.initials, u.verified, u.followers, u.following
      );
    }

    const insertTopic = db.prepare('INSERT INTO topics (slug, name, stories_count) VALUES (?, ?, 0)');
    const topics = [
      ['rust', 'Rust'],
      ['sqlite', 'SQLite'],
      ['design', 'Design'],
      ['mobile', 'Mobile'],
      ['technology', 'Technology'],
      ['engineering', 'Software Engineering'],
      ['writing', 'Writing'],
      ['productivity', 'Productivity'],
      ['performance', 'Performance'],
      ['culture', 'Culture'],
    ];
    for (const [slug, name] of topics) {
      insertTopic.run(slug, name);
    }

    const insertStory = db.prepare(`
      INSERT INTO stories (
        id, slug, author_id, title, subtitle, blocks_json, plain_text,
        cover_image, status, is_staff_pick, word_count, read_time_min,
        claps_count, responses_count, published_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertStoryTopic = db.prepare('INSERT INTO story_topics (story_id, topic_slug) VALUES (?, ?)');

    const daysAgo = (d: number) => new Date(Date.now() - d * 86400_000).toISOString();

    const storiesSeed: Array<{
      id: string;
      slug: string;
      authorId: string;
      title: string;
      subtitle: string;
      cover: string | null;
      staffPick: number;
      claps: number;
      publishedAt: string;
      topics: string[];
      blocks: StoryBlock[];
    }> = [
      {
        id: 's_rust_ws',
        slug: 'why-we-replaced-rest-json-with-binary-websocket-rpc-in-rust',
        authorId: 'u_elena',
        title: 'Why We Replaced REST JSON With Binary WebSocket RPC in Rust',
        subtitle: 'Cutting p99 interaction latency from 140ms to 3ms using MessagePack frames, SQLite WAL, and one multiplexed socket.',
        cover: '/src/assets/images/story_rust_systems_1798113792284.jpg',
        staffPick: 1,
        claps: 1420,
        publishedAt: daysAgo(1),
        topics: ['rust', 'performance', 'engineering'],
        blocks: [
          {
            id: 'b1',
            type: 'paragraph',
            text: 'For years, teams accepted a quiet tax on every click: open an HTTP request, repeat headers, parse verbose JSON keys, wait for a connection pool, and pray the mobile radio didn’t sleep mid-flight. Individually those costs feel harmless. Stacked across a reading feed, claps, highlights, and live responses, they make software feel sluggish.',
          },
          {
            id: 'b2',
            type: 'heading',
            text: 'One socket beats twenty handshakes',
          },
          {
            id: 'b3',
            type: 'paragraph',
            text: 'Moving from chatty REST endpoints to a single persistent WebSocket changed our latency profile overnight. Instead of sending a kilobyte of repetitive field names on every clap or highlight, we serialize compact MessagePack frames over an always-warm connection backed by Axum and Tokio.',
          },
          {
            id: 'b4',
            type: 'code',
            language: 'rust',
            text: `async fn handle_frame(socket: &mut WebSocket, state: &AppState, bin: &[u8]) {\n    let req: RpcRequest = rmp_serde::from_slice(bin).unwrap();\n    let res = state.dispatch(req).await;\n    let payload = rmp_serde::to_vec_named(&res).unwrap();\n    let _ = socket.send(Message::Binary(payload.into())).await;\n}`,
          },
          {
            id: 'b5',
            type: 'quote',
            text: 'The fastest network request is the one you never wait on. Keep a warm local cache, update the screen immediately, and let compact binary deltas settle in the background.',
          },
          {
            id: 'b6',
            type: 'heading',
            text: 'SQLite is faster than most teams think',
          },
          {
            id: 'b7',
            type: 'paragraph',
            text: 'With WAL mode, synchronous NORMAL, a 64 MB page cache, and memory-mapped reads enabled, our single-file SQLite database serves full FTS5 search queries in under two milliseconds. No distributed hops, no cold container wakes, and no cloud connection pool exhaustion.',
          },
          {
            id: 'b8',
            type: 'paragraph',
            text: 'On top of that, we pre-aggregate clap and response counts atomically inside the write transaction. Feed queries touch one composite index and return lean summaries without ever shipping full article bodies until a reader taps into a story.',
          },
        ],
      },
      {
        id: 's_typography',
        slug: 'the-quiet-geometry-of-a-page-you-actually-want-to-finish',
        authorId: 'u_marcus',
        title: 'The Quiet Geometry of a Page You Actually Want to Finish',
        subtitle: 'Why line length, serif proportions, and restrained contrast still outperform every flashy reading trend.',
        cover: '/src/assets/images/story_typography_craft_1798113793727.jpg',
        staffPick: 1,
        claps: 982,
        publishedAt: daysAgo(2),
        topics: ['design', 'writing', 'culture'],
        blocks: [
          {
            id: 't1',
            type: 'paragraph',
            text: 'Great reading interfaces disappear five seconds after you open them. There are no pulsing notification dots, no competing chrome fighting for the edge of your peripheral vision, and no boxes wrapped inside boxes begging to be clicked.',
          },
          {
            id: 't2',
            type: 'subheading',
            text: 'Respect the 680-pixel measure',
          },
          {
            id: 't3',
            type: 'paragraph',
            text: 'When a line of prose stretches past seventy-five characters, the human eye loses track of the return sweep to the next line. By constraining long-form reading columns to roughly 680 pixels and pairing a warm editorial serif with generous 1.72 leading, fatigue drops dramatically.',
          },
          {
            id: 't4',
            type: 'quote',
            text: 'Whitespace is not empty space waiting to be filled with widgets. It is the breathing room that lets an argument land.',
          },
          {
            id: 't5',
            type: 'paragraph',
            text: 'Metadata belongs beneath the headline as quiet inline text separated by delicate typographic dots. Reserve strong color strictly for deliberate actions: the Publish button, the active follow state, and the green highlight a reader leaves behind on a sentence worth remembering.',
          },
        ],
      },
      {
        id: 's_local_first',
        slug: 'local-first-publishing-zero-cloud-databases-zero-latency',
        authorId: 'u_david',
        title: 'Local-First Publishing: Zero Cloud Databases, Zero Latency',
        subtitle: 'How a single WAL-mode SQLite file and FTS5 search can power an entire editorial community effortlessly.',
        cover: '/src/assets/images/story_local_first_1798113794547.jpg',
        staffPick: 1,
        claps: 764,
        publishedAt: daysAgo(3),
        topics: ['sqlite', 'technology', 'performance'],
        blocks: [
          {
            id: 'l1',
            type: 'paragraph',
            text: 'Modern web apps often reach for three separate hosted databases before the first reader arrives. Yet a remarkable fraction of publishing workloads—feeds, highlights, bookmarks, drafts, and full-text search—fit comfortably inside a single embedded SQLite file.',
          },
          {
            id: 'l2',
            type: 'heading',
            text: 'Backups become a single file copy',
          },
          {
            id: 'l3',
            type: 'paragraph',
            text: 'When your entire publication lives in one portable database file with FTS5 indexing, migrating from a laptop to a Rust production server takes seconds. Your schema, composite indexes, and queries remain identical across environments.',
          },
          {
            id: 'l4',
            type: 'code',
            language: 'sql',
            text: `PRAGMA journal_mode = WAL;\nPRAGMA synchronous = NORMAL;\nPRAGMA cache_size = -64000;\nPRAGMA mmap_size = 268435456;\nPRAGMA temp_store = MEMORY;`,
          },
          {
            id: 'l5',
            type: 'paragraph',
            text: 'Paired with a hot client cache that renders optimistic updates in less than a millisecond, the gap between local desktop software and a web application essentially vanishes.',
          },
        ],
      },
      {
        id: 's_compose',
        slug: 'one-compose-multiplatform-codebase-for-ios-android-and-web',
        authorId: 'u_priya',
        title: 'One Compose Multiplatform Codebase for iOS, Android, and Web',
        subtitle: 'Practical patterns for keeping typography, thumb zones, and lazy feeds crisp across every screen.',
        cover: '/src/assets/images/story_mobile_design_1798113793139.jpg',
        staffPick: 0,
        claps: 615,
        publishedAt: daysAgo(5),
        topics: ['mobile', 'engineering', 'design'],
        blocks: [
          {
            id: 'c1',
            type: 'paragraph',
            text: 'Shipping a consistent editorial app to iOS, Android, and the web used to mean building the same reader, highlight popover, and rich composer three times over. Compose Multiplatform lets us share state machines, typography tokens, and article block rendering directly from Kotlin.',
          },
          {
            id: 'c2',
            type: 'heading',
            text: 'Designing for the natural thumb zone',
          },
          {
            id: 'c3',
            type: 'paragraph',
            text: 'On a phone, primary navigation belongs within comfortable thumb reach at the bottom of the screen, while reading surfaces reclaim 85% or more of vertical height. Stable keys in LazyColumn prevent jitter when live clap counters tick upward in real time.',
          },
          {
            id: 'c4',
            type: 'paragraph',
            text: 'On the web, bundling with Bun keeps development feedback instantaneous while preserving the exact same Protobuf and binary WebSocket contract used by our native mobile clients.',
          },
        ],
      },
      {
        id: 's_quiet_reading',
        slug: 'on-building-a-calmer-morning-reading-ritual',
        authorId: 'u_claire',
        title: 'On Building a Calmer Morning Reading Ritual',
        subtitle: 'Ten minutes with three thoughtful essays beats two hours inside an algorithmic scroll.',
        cover: '/src/assets/images/story_quiet_reading_1798113793157.jpg',
        staffPick: 0,
        claps: 894,
        publishedAt: daysAgo(7),
        topics: ['productivity', 'writing', 'culture'],
        blocks: [
          {
            id: 'q1',
            type: 'paragraph',
            text: 'Every morning before opening email, I keep a small reading list of essays saved during the week. No autoplay video, no breaking news alerts—just long-form writing selected with intention.',
          },
          {
            id: 'q2',
            type: 'quote',
            text: 'Highlighting a single paragraph forces you to slow down and converse with the author rather than merely consuming their words.',
          },
          {
            id: 'q3',
            type: 'paragraph',
            text: 'Over a year, those margin notes turn into a quiet personal library—searchable in milliseconds, organized by theme, and ready whenever you sit down to write something of your own.',
          },
        ],
      },
      {
        id: 's_bun_frontend',
        slug: 'why-bun-became-our-default-build-toolchain-for-editorial-web-apps',
        authorId: 'u_demo',
        title: 'Why Bun Became Our Default Build Toolchain for Editorial Web Apps',
        subtitle: 'Near-instant installs, rapid bundling, and clean parity alongside a Rust backend.',
        cover: null,
        staffPick: 0,
        claps: 412,
        publishedAt: daysAgo(9),
        topics: ['performance', 'technology', 'engineering'],
        blocks: [
          {
            id: 'bf1',
            type: 'paragraph',
            text: 'When your backend compiles to a lean Rust binary and your database is a single SQLite file, waiting forty seconds for a frontend install feels archaic. Switching to Bun cut cold installs down to seconds and made clean production builds effortless.',
          },
          {
            id: 'bf2',
            type: 'paragraph',
            text: 'Combined with lazy route splitting—so the classic landing page and feed ship without carrying the rich editor or export hub—readers see content instantly even on modest mobile connections.',
          },
        ],
      },
    ];

    for (const s of storiesSeed) {
      const plainText = blocksToPlainText(s.blocks);
      const wordCount = computeWordCount(s.title, s.subtitle, s.blocks);
      const readTime = computeReadTime(wordCount);
      insertStory.run(
        s.id,
        s.slug,
        s.authorId,
        s.title,
        s.subtitle,
        JSON.stringify(s.blocks),
        plainText,
        s.cover,
        'published',
        s.staffPick,
        wordCount,
        readTime,
        s.claps,
        0,
        s.publishedAt,
        s.publishedAt,
        s.publishedAt
      );
      for (const topicSlug of s.topics) {
        insertStoryTopic.run(s.id, topicSlug);
      }
      syncStoryFts(s.id);
    }

    // Recompute topic counts accurately
    db.exec(`
      UPDATE topics SET stories_count = (
        SELECT COUNT(*) FROM story_topics st
        JOIN stories s ON s.id = st.story_id
        WHERE st.topic_slug = topics.slug AND s.status = 'published'
      );
    `);

    // Seed follows for demo user
    const insertFollow = db.prepare('INSERT INTO follows (follower_id, target_user_id) VALUES (?, ?)');
    insertFollow.run('u_demo', 'u_elena');
    insertFollow.run('u_demo', 'u_marcus');
    insertFollow.run('u_demo', 'u_priya');
    insertFollow.run('u_demo', 'u_claire');

    const insertTopicFollow = db.prepare('INSERT INTO topic_follows (user_id, topic_slug) VALUES (?, ?)');
    insertTopicFollow.run('u_demo', 'rust');
    insertTopicFollow.run('u_demo', 'sqlite');
    insertTopicFollow.run('u_demo', 'design');

    // Seed highlights with inline notes
    const insertHighlight = db.prepare(`
      INSERT INTO highlights (id, story_id, user_id, block_index, start_offset, end_offset, selected_text, note, is_private, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertHighlight.run(
      'h1',
      's_rust_ws',
      'u_marcus',
      0,
      0,
      62,
      'For years, teams accepted a quiet tax on every click: open an',
      'Strong framing on how small latency budgets quietly compound.',
      0,
      daysAgo(1)
    );
    insertHighlight.run(
      'h2',
      's_typography',
      'u_claire',
      3,
      0,
      78,
      'Whitespace is not empty space waiting to be filled with widgets. It is the bre',
      'Every product designer should print this out above their desk.',
      0,
      daysAgo(2)
    );
    insertHighlight.run(
      'h3',
      's_local_first',
      'u_demo',
      4,
      0,
      65,
      'Paired with a hot client cache that renders optimistic updates in',
      'Save for our Compose Multiplatform offline sync spec.',
      1,
      daysAgo(2)
    );

    // Seed threaded responses
    const insertResponse = db.prepare(`
      INSERT INTO responses (id, story_id, user_id, parent_id, body, claps_count, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertResponse.run(
      'r1',
      's_rust_ws',
      'u_marcus',
      null,
      'Moving our interactive reading highlights over a single persistent WebSocket made selecting text feel like native desktop ink.',
      42,
      daysAgo(1)
    );
    insertResponse.run(
      'r2',
      's_rust_ws',
      'u_elena',
      'r1',
      'Exactly—and keeping the MessagePack payload typed across Rust and Kotlin removes an entire class of parsing drift.',
      19,
      daysAgo(0)
    );
    insertResponse.run(
      'r3',
      's_typography',
      'u_claire',
      null,
      'The 680px column width is the single biggest upgrade anyone can give an editorial web app.',
      28,
      daysAgo(1)
    );
    insertResponse.run(
      'r4',
      's_local_first',
      'u_priya',
      null,
      'SQLite FTS5 paired with WAL mode has handled every mobile search feature we shipped without a single cloud instance.',
      31,
      daysAgo(2)
    );

    // Update pre-aggregated response counts
    db.exec(`
      UPDATE stories SET responses_count = (
        SELECT COUNT(*) FROM responses r WHERE r.story_id = stories.id
      );
    `);

    // Seed reading lists for demo user
    const insertList = db.prepare(`
      INSERT INTO reading_lists (id, user_id, name, description, is_private, is_default, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertList.run('list_default', 'u_demo', 'Reading list', 'Your saved stories for calm weekend reading.', 1, 1, daysAgo(1));
    insertList.run('list_arch', 'u_demo', 'Systems & Speed', 'Essays on Rust, SQLite WAL, binary RPC, and local-first software.', 0, 0, daysAgo(1));

    const insertListItem = db.prepare('INSERT INTO reading_list_items (list_id, story_id) VALUES (?, ?)');
    insertListItem.run('list_default', 's_typography');
    insertListItem.run('list_default', 's_quiet_reading');
    insertListItem.run('list_arch', 's_rust_ws');
    insertListItem.run('list_arch', 's_local_first');
    insertListItem.run('list_arch', 's_compose');
  });

  seedTx();
}

initSchema();
seedIfEmpty();
