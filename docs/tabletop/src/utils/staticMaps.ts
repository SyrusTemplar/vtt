import type { MapFileSummary } from '../types';
import { DEFAULT_STONE_KEEP_TXT } from '../constants/defaultMapText';
import { resolveStaticAssetUrl } from '../constants/presets';
import { parseMapConfigText } from './mapConfigParser';

const DEFAULT_FALLBACK_MANIFEST = ['stone_keep.txt'];

export async function listStaticPremadeMaps(): Promise<{
  summaries: MapFileSummary[];
  texts: Record<string, string>;
}> {
  let filenames = DEFAULT_FALLBACK_MANIFEST;
  try {
    const manifestRes = await fetch(resolveStaticAssetUrl('maps/index.json'), {
      cache: 'no-store',
    });
    if (manifestRes.ok) {
      const parsed = (await manifestRes.json()) as unknown;
      if (Array.isArray(parsed)) {
        filenames = parsed
          .filter((x): x is string => typeof x === 'string' && x.endsWith('.txt') && !x.includes('..'))
          .sort();
      }
    }
  } catch {
    // Fallback to default stone_keep.txt (e.g. file:// protocol)
  }

  const summaries: MapFileSummary[] = [];
  const texts: Record<string, string> = {};

  await Promise.all(
    filenames.map(async (filename) => {
      let rawText: string | null = null;
      try {
        const res = await fetch(resolveStaticAssetUrl(`maps/${filename}`), {
          cache: 'no-store',
        });
        if (res.ok) {
          rawText = await res.text();
        }
      } catch {
        // Fallback below for file:// protocol
      }
      if (!rawText && filename === 'stone_keep.txt') {
        rawText = DEFAULT_STONE_KEEP_TXT;
      }
      if (!rawText) return;

      texts[filename] = rawText;
      const parsed = parseMapConfigText(rawText);
      summaries.push({
        filename,
        roomName: parsed.roomName,
        gridCols: parsed.gridCols,
        gridRows: parsed.gridRows,
        squareDpi: parsed.squareDpi,
        tokenCount: parsed.tokens.length,
        battlemapUrl: parsed.battlemapUrl,
      });
    })
  );

  summaries.sort((a, b) => a.filename.localeCompare(b.filename));
  return { summaries, texts };
}

export async function fetchStaticPremadeMapText(filename: string): Promise<string | null> {
  const clean = filename.trim();
  if (!clean || clean.includes('/') || clean.includes('\\') || clean.includes('..')) {
    return null;
  }
  try {
    const res = await fetch(resolveStaticAssetUrl(`maps/${clean}`), { cache: 'no-store' });
    if (res.ok) return await res.text();
  } catch {
    // Fallback below when opened directly via file://
  }
  if (clean === 'stone_keep.txt') {
    return DEFAULT_STONE_KEEP_TXT;
  }
  return null;
}

export async function fetchRemoteMapTextBrowser(rawUrl: string): Promise<string> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Remote config URL is required.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid URL format. Use https://...');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// and https:// URLs are supported.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(parsed.toString(), { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Remote server returned HTTP ${res.status}`);
    }
    const text = await res.text();
    if (text.length > 256 * 1024) {
      throw new Error('Remote text file exceeds 256 KB limit.');
    }
    return text;
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Timed out fetching remote .txt file.');
    }
    if (err instanceof TypeError) {
      throw new Error(
        'Could not fetch remote URL (check CORS headers on the remote server or use https://).'
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
