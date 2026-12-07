export const MAP_PRESETS = [
  {
    label: 'Stone Keep Courtyard',
    url: 'images/battlemap_stone_keep_1796366930073.jpg',
  },
];

export const TOKEN_PRESETS = [
  {
    label: 'Vanguard Paladin',
    url: 'images/token_paladin_knight_1796366930701.jpg',
    defaultColor: '#3b82f6',
  },
  {
    label: 'Arcane Spellcaster',
    url: 'images/token_arcane_mage_1796366931194.jpg',
    defaultColor: '#10b981',
  },
  {
    label: 'Shadow Rogue',
    url: 'images/token_shadow_rogue_1796366931589.jpg',
    defaultColor: '#f59e0b',
  },
  {
    label: 'Crimson Drake',
    url: 'images/token_crimson_dragon_1796366931579.jpg',
    defaultColor: '#ef4444',
  },
];

export const PLAYER_COLORS = [
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#8b5cf6',
  '#06b6d4',
  '#ec4899',
];

export function isValidClientImageUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.includes('..')) return false;
  if (trimmed.startsWith('images/') || trimmed.startsWith('/src/assets/images/')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function resolveStaticAssetUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;

  const cleanRel = trimmed
    .replace(/^\/?src\/assets\/images\//, 'images/')
    .replace(/^\/+/, '');

  if (typeof window === 'undefined' || window.location.protocol === 'file:') {
    return cleanRel;
  }
  // Strip /dm, /dm.html, /index.html, or /404.html so assets resolve from app root on GitHub Pages
  const basePath = window.location.pathname
    .replace(/\/dm\.html$/i, '/')
    .replace(/\/index\.html$/i, '/')
    .replace(/\/404\.html$/i, '/')
    .replace(/\/dm\/?$/i, '/');
  const normalizedBase = basePath.endsWith('/') ? basePath : `${basePath}/`;
  return `${normalizedBase}${cleanRel}`;
}
