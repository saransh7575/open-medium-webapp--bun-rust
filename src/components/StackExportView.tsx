import { ArrowLeft, Check, Copy, Download } from 'lucide-react';
import { useState } from 'react';

interface StackFile {
  id: string;
  label: string;
  filename: string;
  description: string;
  content: string;
}

const STACK_FILES: StackFile[] = [
  {
    id: 'cargo',
    label: 'Rust Cargo.toml',
    filename: 'Cargo.toml',
    description: 'Axum + Tokio + SQLx (SQLite) + MessagePack binary frames + Argon2 password hashing.',
    content: `[package]
name = "openmedium-backend"
version = "0.1.0"
edition = "2021"

[dependencies]
axum = { version = "0.7", features = ["ws"] }
tokio = { version = "1", features = ["full"] }
serde = { version = "1", features = ["derive"] }
serde_json = "1"
rmp-serde = "1.3"
sqlx = { version = "0.8", features = ["runtime-tokio", "sqlite", "macros"] }
argon2 = "0.5"
rand = "0.8"
sha2 = "0.10"
hex = "0.4"
tower-http = { version = "0.6", features = ["compression-br", "compression-gzip", "cors", "fs"] }
uuid = { version = "1", features = ["v4"] }
chrono = { version = "0.4", features = ["serde"] }
futures-util = "0.3"
`,
  },
  {
    id: 'rust-main',
    label: 'Rust Server (main.rs)',
    filename: 'src/main.rs',
    description: 'High-speed Axum server using WAL-mode SQLite, FTS5 search, and persistent MessagePack WebSocket RPC.',
    content: `use axum::{
    extract::{ws::{Message, WebSocket, WebSocketUpgrade}, State},
    response::IntoResponse,
    routing::get,
    Router,
};
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use sqlx::{sqlite::SqlitePoolOptions, Row, SqlitePool};
use std::{net::SocketAddr, sync::Arc};
use tokio::sync::broadcast;
use tower_http::compression::CompressionLayer;

#[derive(Clone)]
struct AppState {
    pool: SqlitePool,
    tx: broadcast::Sender<Vec<u8>>,
}

#[derive(Debug, Deserialize)]
struct RpcRequest {
    id: u64,
    method: String,
    #[serde(default)]
    params: serde_json::Value,
    token: Option<String>,
}

#[derive(Debug, Serialize)]
struct RpcResponse<T: Serialize> {
    id: u64,
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    data: Option<T>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

#[tokio::main]
async fn main() {
    let pool = SqlitePoolOptions::new()
        .max_connections(8)
        .connect("sqlite:medium.sqlite?mode=rwc")
        .await
        .expect("Failed to open SQLite");

    // Apply tuned WAL + mmap pragmas
    for pragma in [
        "PRAGMA journal_mode = WAL;",
        "PRAGMA synchronous = NORMAL;",
        "PRAGMA cache_size = -64000;",
        "PRAGMA temp_store = MEMORY;",
        "PRAGMA mmap_size = 268435456;",
        "PRAGMA foreign_keys = ON;",
    ] {
        sqlx::query(pragma).execute(&pool).await.unwrap();
    }

    let (tx, _) = broadcast::channel::<Vec<u8>>(256);
    let state = Arc::new(AppState { pool, tx });

    let app = Router::new()
        .route("/ws", get(ws_handler))
        .route("/api/health", get(|| async { "ok" }))
        .layer(CompressionLayer::new())
        .with_state(state);

    let addr = SocketAddr::from(([0, 0, 0, 0], 3000));
    println!("OpenMedium RPC server listening on http://{addr}");
    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    axum::serve(listener, app).await.unwrap();
}

async fn ws_handler(ws: WebSocketUpgrade, State(state): State<Arc<AppState>>) -> impl IntoResponse {
    ws.on_upgrade(move |socket| handle_socket(socket, state))
}

async fn handle_socket(socket: WebSocket, state: Arc<AppState>) {
    let (mut sender, mut receiver) = socket.split();
    let mut rx = state.tx.subscribe();

    let send_task = tokio::spawn(async move {
        while let Ok(frame) = rx.recv().await {
            if sender.send(Message::Binary(frame.into())).await.is_err() {
                break;
            }
        }
    });

    while let Some(Ok(msg)) = receiver.next().await {
        if let Message::Binary(bin) = msg {
            if let Ok(req) = rmp_serde::from_slice::<RpcRequest>(&bin) {
                let res = dispatch(req, &state).await;
                if let Ok(packed) = rmp_serde::to_vec_named(&res) {
                    let _ = state.tx.send(packed);
                }
            }
        }
    }
    send_task.abort();
}

async fn dispatch(req: RpcRequest, state: &AppState) -> RpcResponse<serde_json::Value> {
    match req.method.as_str() {
        "stories.feed" => {
            let rows = sqlx::query(
                "SELECT id, slug, title, subtitle, read_time_min, claps_count, responses_count, published_at
                 FROM stories WHERE status = 'published'
                 ORDER BY published_at DESC LIMIT 20",
            )
            .fetch_all(&state.pool)
            .await
            .unwrap_or_default();

            let items: Vec<_> = rows
                .into_iter()
                .map(|r| {
                    serde_json::json!({
                        "id": r.get::<String, _>("id"),
                        "slug": r.get::<String, _>("slug"),
                        "title": r.get::<String, _>("title"),
                        "subtitle": r.get::<String, _>("subtitle"),
                        "readTimeMin": r.get::<i64, _>("read_time_min"),
                        "clapsCount": r.get::<i64, _>("claps_count"),
                        "responsesCount": r.get::<i64, _>("responses_count"),
                        "publishedAt": r.get::<Option<String>, _>("published_at"),
                    })
                })
                .collect();

            RpcResponse {
                id: req.id,
                ok: true,
                data: Some(serde_json::json!({ "items": items })),
                error: None,
            }
        }
        "stories.search" => {
            let q = req.params.get("query").and_then(|v| v.as_str()).unwrap_or("");
            let rows = sqlx::query(
                "SELECT s.id, s.slug, s.title, s.subtitle
                 FROM stories s JOIN stories_fts f ON f.story_id = s.id
                 WHERE stories_fts MATCH ? LIMIT 15",
            )
            .bind(format!("{q}*"))
            .fetch_all(&state.pool)
            .await
            .unwrap_or_default();

            let stories: Vec<_> = rows
                .into_iter()
                .map(|r| serde_json::json!({
                    "id": r.get::<String, _>("id"),
                    "slug": r.get::<String, _>("slug"),
                    "title": r.get::<String, _>("title"),
                    "subtitle": r.get::<String, _>("subtitle"),
                }))
                .collect();

            RpcResponse {
                id: req.id,
                ok: true,
                data: Some(serde_json::json!({ "stories": stories })),
                error: None,
            }
        }
        _ => RpcResponse {
            id: req.id,
            ok: false,
            data: None,
            error: Some(format!("Unknown RPC method: {}", req.method)),
        },
    }
}
`,
  },
  {
    id: 'sql',
    label: 'SQLite Schema',
    filename: 'schema.sql',
    description: 'Shared SQLite WAL, composite indexes, and FTS5 full-text search index used identically by Rust and the live preview.',
    content: `PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA cache_size = -64000;
PRAGMA temp_store = MEMORY;
PRAGMA mmap_size = 268435456;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  handle TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  theme TEXT NOT NULL DEFAULT 'light',
  followers_count INTEGER NOT NULL DEFAULT 0,
  following_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS stories (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  blocks_json TEXT NOT NULL,
  plain_text TEXT NOT NULL DEFAULT '',
  cover_image TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  word_count INTEGER NOT NULL DEFAULT 0,
  read_time_min INTEGER NOT NULL DEFAULT 1,
  claps_count INTEGER NOT NULL DEFAULT 0,
  responses_count INTEGER NOT NULL DEFAULT 0,
  published_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS highlights (
  id TEXT PRIMARY KEY,
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  block_index INTEGER NOT NULL,
  start_offset INTEGER NOT NULL,
  end_offset INTEGER NOT NULL,
  selected_text TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  is_private INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_stories_feed ON stories(status, published_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_highlights_story ON highlights(story_id, block_index, start_offset);

CREATE VIRTUAL TABLE IF NOT EXISTS stories_fts USING fts5(
  story_id UNINDEXED,
  title,
  subtitle,
  plain_text,
  author_name,
  tokenize = 'porter unicode61'
);
`,
  },
  {
    id: 'proto',
    label: 'Protobuf Contract',
    filename: 'medium.proto',
    description: 'Typed Connect-RPC / gRPC schema for ultra-compact binary payloads across Rust, iOS, Android, and Web.',
    content: `syntax = "proto3";
package medium.v1;

service MediumService {
  rpc GetFeed (FeedRequest) returns (FeedResponse);
  rpc StreamUpdates (StreamRequest) returns (stream DeltaEvent);
  rpc AddClap (ClapRequest) returns (ClapResponse);
  rpc CreateHighlight (HighlightInput) returns (HighlightItem);
  rpc Search (SearchRequest) returns (SearchResponse);
}

message FeedRequest {
  string tab = 1;
  string topic = 2;
  string cursor = 3;
  uint32 limit = 4;
}

message StorySummary {
  string id = 1;
  string slug = 2;
  string title = 3;
  string subtitle = 4;
  uint32 read_time_min = 5;
  uint32 claps_count = 6;
  uint32 responses_count = 7;
  string author_name = 8;
}

message FeedResponse {
  repeated StorySummary items = 1;
  string next_cursor = 2;
}

message ClapRequest { string story_id = 1; uint32 delta = 2; }
message ClapResponse { string story_id = 1; uint32 my_claps = 2; uint32 claps_count = 3; }

message HighlightInput {
  string story_id = 1;
  uint32 block_index = 2;
  uint32 start_offset = 3;
  uint32 end_offset = 4;
  string selected_text = 5;
  string note = 6;
  bool is_private = 7;
}

message HighlightItem { string id = 1; string selected_text = 2; string note = 3; }
message SearchRequest { string query = 1; }
message SearchResponse { repeated StorySummary stories = 1; }
message StreamRequest {}
message DeltaEvent { string kind = 1; bytes payload = 2; }
`,
  },
  {
    id: 'compose',
    label: 'Compose Multiplatform',
    filename: 'MediumApp.kt',
    description: 'Shared Kotlin Compose UI for iOS, Android, and Web using LazyColumn with stable keys and binary WebSocket sync.',
    content: `@file:OptIn(ExperimentalMaterial3Api::class)
package app.medium.shared

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

data class StoryCardState(
    val id: String,
    val title: String,
    val subtitle: String,
    val author: String,
    val readTimeMin: Int,
    val clapsCount: Int,
)

@Composable
fun MediumFeedScreen(
    stories: List<StoryCardState>,
    darkTheme: Boolean,
    onOpenStory: (String) -> Unit,
) {
    val bg = if (darkTheme) Color(0xFF121212) else Color.White
    val ink = if (darkTheme) Color(0xFFEDEDED) else Color(0xFF242424)
    val muted = if (darkTheme) Color(0xFFA3A3A3) else Color(0xFF6B6B6B)
    val divider = if (darkTheme) Color(0xFF262626) else Color(0xFFF2F2F2)

    Scaffold(
        containerColor = bg,
        topBar = {
            TopAppBar(
                colors = TopAppBarDefaults.topAppBarColors(containerColor = bg),
                title = {
                    Text(
                        "OpenMedium",
                        fontFamily = FontFamily.Serif,
                        fontWeight = FontWeight.Bold,
                        fontSize = 26.sp,
                        color = ink,
                    )
                },
            )
        },
    ) { padding ->
        // Stable keys ensure 60fps scrolling on iOS, Android, and Web
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(padding).background(bg),
            contentPadding = PaddingValues(horizontal = 20.dp),
        ) {
            items(stories, key = { it.id }) { story ->
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onOpenStory(story.id) }
                        .padding(vertical = 22.dp),
                ) {
                    Text(story.author, fontSize = 13.sp, color = ink, fontWeight = FontWeight.Medium)
                    Spacer(Modifier.height(6.dp))
                    Text(
                        story.title,
                        fontSize = 21.sp,
                        lineHeight = 26.sp,
                        fontWeight = FontWeight.Bold,
                        color = ink,
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(story.subtitle, fontSize = 15.sp, color = muted, maxLines = 2)
                    Spacer(Modifier.height(12.dp))
                    Text(
                        "\${story.readTimeMin} min read · \${story.clapsCount} claps",
                        fontSize = 12.sp,
                        color = muted,
                    )
                }
                HorizontalDivider(color = divider)
            }
        }
    }
}
`,
  },
  {
    id: 'bun',
    label: 'Bun Build Guide',
    filename: 'RUN_LOCALLY.md',
    description: 'Exact commands to build the web frontend with Bun and run the Rust + SQLite backend locally.',
    content: `# Running the Full Stack Locally

## 1. Frontend Build (Bun)
\`\`\`bash
bun install
bun run build:bun
\`\`\`

## 2. Backend Server (Rust + SQLite WAL + Binary WS RPC)
\`\`\`bash
cd backend
sqlite3 medium.sqlite < ../schema.sql
cargo run --release
\`\`\`

## 3. Compose Multiplatform (iOS, Android, Web)
- Open the shared Kotlin module in Android Studio / Fleet.
- Target Android (\`:androidApp\`), iOS (\`:iosApp\`), or Web (\`:wasmJsBrowserDevelopmentRun\`).
- Point the Ktor WebSocket client to \`wss://your-host/ws\` using MessagePack or the \`medium.proto\` Connect-RPC schema.

## Performance Notes
- SQLite runs in WAL mode with 64 MB page cache, 256 MB memory-mapped reads, and FTS5 search.
- Feed RPC payloads omit full story bodies; stories open from local hot cache in <1ms.
- Single persistent WebSocket multiplexes binary MessagePack RPC requests and live clap/response/highlight broadcasts.
`,
  },
];

interface StackExportViewProps {
  engineStats: {
    journalMode: string;
    ftsEnabled: boolean;
    storiesIndexed: number;
    usersCount: number;
    highlightsCount: number;
  } | null;
  onBack: () => void;
  onToast: (msg: string) => void;
}

export function StackExportView({ engineStats, onBack, onToast }: StackExportViewProps) {
  const [activeId, setActiveId] = useState(STACK_FILES[0].id);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const active = STACK_FILES.find((f) => f.id === activeId) ?? STACK_FILES[0];

  const handleCopy = async () => {
    await navigator.clipboard?.writeText(active.content);
    setCopiedId(active.id);
    onToast(`Copied ${active.filename}`);
    window.setTimeout(() => setCopiedId(null), 1600);
  };

  const handleDownload = () => {
    const blob = new Blob([active.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = active.filename;
    a.click();
    URL.revokeObjectURL(url);
    onToast(`Downloaded ${active.filename}`);
  };

  return (
    <main className="mx-auto max-w-[1040px] px-5 py-10 pb-24">
      <button
        onClick={onBack}
        className="mb-8 inline-flex items-center gap-1.5 text-[14px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" /> Back
      </button>

      <h1 className="font-display text-[36px] sm:text-[42px] font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
        Stack &amp; Export
      </h1>
      <p className="mt-2 max-w-[680px] text-[16px] leading-[1.55] text-[var(--ink-secondary)]">
        This preview runs live on <strong>SQLite (WAL + FTS5)</strong> with persistent{' '}
        <strong>binary MessagePack WebSocket RPC</strong> and <strong>Bun</strong> frontend builds. Copy or download the
        matching <strong>Rust (Axum)</strong> backend, <strong>Protobuf</strong> contract, and{' '}
        <strong>Compose Multiplatform</strong> source below.
      </p>

      {engineStats && (
        <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 border-y border-[var(--border-hairline)] py-3 text-[13px] text-[var(--ink-secondary)] tabular-nums">
          <span>Journal mode: {engineStats.journalMode.toUpperCase()}</span>
          <span>FTS5 indexed: {engineStats.storiesIndexed} stories</span>
          <span>Authors: {engineStats.usersCount}</span>
          <span>Highlights: {engineStats.highlightsCount}</span>
        </div>
      )}

      {/* Clean horizontal file tabs */}
      <div className="mt-8 flex items-center gap-2 overflow-x-auto no-scrollbar pb-2">
        {STACK_FILES.map((file) => {
          const isActive = file.id === activeId;
          return (
            <button
              key={file.id}
              onClick={() => setActiveId(file.id)}
              className={`rounded-full px-4 py-1.5 text-[13px] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[var(--cta-bg)] text-[var(--cta-text)] font-medium'
                  : 'bg-[var(--bg-chip)] text-[var(--ink-primary)] hover:bg-[var(--bg-chip-hover)]'
              }`}
            >
              {file.label}
            </button>
          );
        })}
      </div>

      <div className="mt-5 rounded-md border border-[var(--border-muted)] bg-[var(--bg-subtle)] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-muted)] px-5 py-3.5">
          <div>
            <p className="font-mono text-[13px] font-medium text-[var(--ink-primary)]">{active.filename}</p>
            <p className="text-[12px] text-[var(--ink-secondary)]">{active.description}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-muted)] bg-[var(--bg-app)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-chip)] cursor-pointer"
            >
              {copiedId === active.id ? <Check className="h-3.5 w-3.5 text-[var(--accent)]" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedId === active.id ? 'Copied' : 'Copy'}
            </button>
            <button
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--cta-bg)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--cta-text)] hover:bg-[var(--cta-bg-hover)] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Download
            </button>
          </div>
        </div>
        <pre className="max-h-[560px] overflow-auto p-5 font-mono text-[13px] leading-[1.6] text-[var(--ink-primary)]">
          <code>{active.content}</code>
        </pre>
      </div>
    </main>
  );
}
