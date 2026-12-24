export type BlockType = 'paragraph' | 'heading' | 'subheading' | 'quote' | 'code' | 'divider' | 'image';

export interface StoryBlock {
  id: string;
  type: BlockType;
  text: string;
  caption?: string;
  language?: string;
  url?: string;
}

export interface UserSummary {
  id: string;
  name: string;
  handle: string;
  bio: string;
  avatarColor: string;
  initials: string;
  verified?: boolean;
  followersCount: number;
  followingCount: number;
  isFollowing?: boolean;
}

export interface UserSession extends UserSummary {
  email: string;
  theme: 'light' | 'dark';
  storiesCount: number;
  listsCount: number;
}

export interface Topic {
  slug: string;
  name: string;
  storiesCount: number;
  isFollowing?: boolean;
}

export interface StorySummary {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  coverImage: string | null;
  status: 'draft' | 'published';
  publishedAt: string | null;
  updatedAt: string;
  readTimeMin: number;
  wordCount: number;
  clapsCount: number;
  responsesCount: number;
  myClaps: number;
  isSaved: boolean;
  isStaffPick: boolean;
  topics: { slug: string; name: string }[];
  author: UserSummary;
}

export interface HighlightItem {
  id: string;
  storyId: string;
  blockIndex: number;
  startOffset: number;
  endOffset: number;
  selectedText: string;
  note: string;
  isPrivate: boolean;
  createdAt: string;
  author: {
    id: string;
    name: string;
    handle: string;
    initials: string;
    avatarColor: string;
  };
  storyTitle?: string;
  storySlug?: string;
}

export interface ResponseItem {
  id: string;
  storyId: string;
  parentId: string | null;
  body: string;
  clapsCount: number;
  createdAt: string;
  author: {
    id: string;
    name: string;
    handle: string;
    initials: string;
    avatarColor: string;
    verified?: boolean;
  };
}

export interface StoryDetail extends StorySummary {
  blocks: StoryBlock[];
  highlights: HighlightItem[];
  savedListIds: string[];
}

export interface ReadingList {
  id: string;
  name: string;
  description: string;
  isPrivate: boolean;
  isDefault: boolean;
  storiesCount: number;
  previewImages: string[];
  storyIds: string[];
  updatedAt: string;
}

export interface FeedResponse {
  items: StorySummary[];
  nextCursor: string | null;
  latencyMs: number;
}

export interface BootstrapPayload {
  user: UserSession | null;
  topics: Topic[];
  staffPicks: StorySummary[];
  whoToFollow: UserSummary[];
  readingLists: ReadingList[];
  feed: FeedResponse;
  engineStats: {
    journalMode: string;
    ftsEnabled: boolean;
    storiesIndexed: number;
    usersCount: number;
    highlightsCount: number;
  };
}

export interface RpcRequest {
  id: number;
  method: string;
  params?: Record<string, unknown>;
  token?: string | null;
}

export interface RpcResponse<T = unknown> {
  id: number;
  ok: boolean;
  data?: T;
  error?: string;
  ms?: number;
}

export interface RpcEvent {
  event: 'clap_updated' | 'response_added' | 'highlight_updated' | 'story_published' | 'follow_updated';
  payload: Record<string, unknown>;
}
