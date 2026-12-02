const LOCAL_STORAGE_KEY = 'reach_jahana_leaderboard_v1';
const MAX_ENTRIES = 20;

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
  ?.trim()
  .replace(/\/rest\/v1\/?$/i, '')
  .replace(/\/+$/, '');
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
const TABLE_NAME = 'reach_jahana_scores';

export function isCloudLeaderboardEnabled() {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

function normalizeEntry(entry) {
  return {
    id: entry.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: String(entry.name || 'Guest').trim().slice(0, 24) || 'Guest',
    score: Math.max(0, Math.floor(Number(entry.score) || 0)),
    mazesCleared: Math.max(0, Math.floor(Number(entry.mazesCleared ?? entry.mazes_cleared) || 0)),
    giftsCollected: Math.max(0, Math.floor(Number(entry.giftsCollected ?? entry.gifts_collected) || 0)),
    createdAt: entry.createdAt || entry.created_at || new Date().toISOString(),
  };
}

function readLocalLeaderboard() {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeEntry)
      .sort((a, b) => b.score - a.score || new Date(a.createdAt) - new Date(b.createdAt))
      .slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

function writeLocalLeaderboard(entries) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
  } catch {
    // Ignore storage quota errors
  }
}

function buildSupabaseHeaders(extra = {}) {
  const headers = {
    apikey: SUPABASE_ANON_KEY,
    ...extra,
  };
  // Legacy anon keys are JWTs (eyJ...); new sb_publishable_ keys must not be sent as Bearer tokens
  if (SUPABASE_ANON_KEY?.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${SUPABASE_ANON_KEY}`;
  }
  return headers;
}

export async function fetchLeaderboard() {
  if (isCloudLeaderboardEnabled()) {
    try {
      const url = `${SUPABASE_URL}/rest/v1/${TABLE_NAME}?select=id,name,score,mazes_cleared,gifts_collected,created_at&order=score.desc,created_at.asc&limit=${MAX_ENTRIES}`;
      const res = await fetch(url, {
        headers: buildSupabaseHeaders(),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = await res.json();
      const normalized = Array.isArray(rows) ? rows.map(normalizeEntry) : [];
      writeLocalLeaderboard(normalized);
      return { entries: normalized, source: 'cloud' };
    } catch {
      return { entries: readLocalLeaderboard(), source: 'local-fallback' };
    }
  }

  return { entries: readLocalLeaderboard(), source: 'local' };
}

export async function submitLeaderboardScore({ name, score, mazesCleared, giftsCollected }) {
  const cleanName = String(name || '').trim().slice(0, 24);
  if (!cleanName) {
    throw new Error('Please enter your name.');
  }

  const cleanScore = Math.max(0, Math.floor(Number(score) || 0));
  const cleanMazes = Math.max(0, Math.floor(Number(mazesCleared) || 0));
  const cleanGifts = Math.max(0, Math.floor(Number(giftsCollected) || 0));

  if (isCloudLeaderboardEnabled()) {
    try {
      const url = `${SUPABASE_URL}/rest/v1/${TABLE_NAME}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: buildSupabaseHeaders({
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        }),
        body: JSON.stringify({
          name: cleanName,
          score: cleanScore,
          mazes_cleared: cleanMazes,
          gifts_collected: cleanGifts,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const inserted = await res.json();
      const savedEntry = normalizeEntry(Array.isArray(inserted) ? inserted[0] : inserted);
      const { entries } = await fetchLeaderboard();
      return { entry: savedEntry, entries, source: 'cloud' };
    } catch {
      // Fall through to local persistence so player's score isn't lost on network failure
    }
  }

  const existing = readLocalLeaderboard();
  const savedEntry = normalizeEntry({
    name: cleanName,
    score: cleanScore,
    mazesCleared: cleanMazes,
    giftsCollected: cleanGifts,
  });
  const updated = [...existing, savedEntry]
    .sort((a, b) => b.score - a.score || new Date(a.createdAt) - new Date(b.createdAt))
    .slice(0, MAX_ENTRIES);
  writeLocalLeaderboard(updated);

  return {
    entry: savedEntry,
    entries: updated,
    source: isCloudLeaderboardEnabled() ? 'local-fallback' : 'local',
  };
}
