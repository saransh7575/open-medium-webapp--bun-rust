export function formatCompactNumber(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(num);
}

export function formatStoryDate(iso: string | null): string {
  if (!iso) return 'Draft';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

export const COVER_GALLERY = [
  {
    label: 'Systems Architecture',
    url: '/src/assets/images/story_rust_systems_1798113792284.jpg',
  },
  {
    label: 'Letterpress Type',
    url: '/src/assets/images/story_typography_craft_1798113793727.jpg',
  },
  {
    label: 'Reading Desk',
    url: '/src/assets/images/story_quiet_reading_1798113793157.jpg',
  },
  {
    label: 'Wireframe Study',
    url: '/src/assets/images/story_mobile_design_1798113793139.jpg',
  },
  {
    label: 'Library Atrium',
    url: '/src/assets/images/story_local_first_1798113794547.jpg',
  },
];
