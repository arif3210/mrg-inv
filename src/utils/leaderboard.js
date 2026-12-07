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

function sortEntries(entries) {
  return [...entries].sort(
    (a, b) => b.score - a.score || new Date(a.createdAt) - new Date(b.createdAt)
  );
}

// Collapse duplicate player names (case-insensitive), keeping each player's highest score
export function dedupeLeaderboard(entries) {
  const bestByName = new Map();
  for (const raw of entries) {
    const entry = normalizeEntry(raw);
    const key = entry.name.trim().toLowerCase();
    const existing = bestByName.get(key);
    if (!existing) {
      bestByName.set(key, entry);
      continue;
    }
    const isBetterScore = entry.score > existing.score;
    const isEarlierTie =
      entry.score === existing.score &&
      new Date(entry.createdAt) < new Date(existing.createdAt);
    if (isBetterScore || isEarlierTie) {
      bestByName.set(key, entry);
    }
  }
  return sortEntries(bestByName.values()).slice(0, MAX_ENTRIES);
}

function readLocalLeaderboard() {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return dedupeLeaderboard(parsed);
  } catch {
    return [];
  }
}

function writeLocalLeaderboard(entries) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(dedupeLeaderboard(entries)));
  } catch {
    // Ignore storage quota errors
  }
}

function upsertLocalEntry({ name, score, mazesCleared, giftsCollected }) {
  const existingList = readLocalLeaderboard();
  const key = name.trim().toLowerCase();
  const matchIdx = existingList.findIndex((item) => item.name.trim().toLowerCase() === key);

  if (matchIdx !== -1) {
    const existing = existingList[matchIdx];
    if (score <= existing.score) {
      return { entry: existing, entries: existingList, outcome: 'kept-higher' };
    }
    const updatedEntry = normalizeEntry({
      id: existing.id,
      name,
      score,
      mazesCleared,
      giftsCollected,
      createdAt: new Date().toISOString(),
    });
    const next = [...existingList];
    next[matchIdx] = updatedEntry;
    const sorted = dedupeLeaderboard(next);
    writeLocalLeaderboard(sorted);
    return { entry: updatedEntry, entries: sorted, outcome: 'updated' };
  }

  const newEntry = normalizeEntry({ name, score, mazesCleared, giftsCollected });
  const sorted = dedupeLeaderboard([...existingList, newEntry]);
  writeLocalLeaderboard(sorted);
  return { entry: newEntry, entries: sorted, outcome: 'inserted' };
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
      const url = `${SUPABASE_URL}/rest/v1/${TABLE_NAME}?select=id,name,score,mazes_cleared,gifts_collected,created_at&order=score.desc,created_at.asc&limit=100`;
      const res = await fetch(url, {
        headers: buildSupabaseHeaders(),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = await res.json();
      const deduped = dedupeLeaderboard(Array.isArray(rows) ? rows : []);
      writeLocalLeaderboard(deduped);
      return { entries: deduped, source: 'cloud' };
    } catch {
      return { entries: readLocalLeaderboard(), source: 'local-fallback' };
    }
  }

  return { entries: readLocalLeaderboard(), source: 'local' };
}

async function fetchExistingCloudBest(cleanName) {
  const url = `${SUPABASE_URL}/rest/v1/${TABLE_NAME}?select=id,name,score,mazes_cleared,gifts_collected,created_at&order=score.desc&limit=100`;
  const res = await fetch(url, { headers: buildSupabaseHeaders() });
  if (!res.ok) return null;
  const rows = await res.json();
  if (!Array.isArray(rows)) return null;
  const key = cleanName.trim().toLowerCase();
  const matches = rows
    .map(normalizeEntry)
    .filter((r) => r.name.trim().toLowerCase() === key)
    .sort((a, b) => b.score - a.score);
  return matches[0] || null;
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
      const previousBest = await fetchExistingCloudBest(cleanName);

      // Prefer atomic Postgres upsert RPC (only overwrites when new score > existing score)
      const rpcUrl = `${SUPABASE_URL}/rest/v1/rpc/submit_wedding_maze_score`;
      const rpcRes = await fetch(rpcUrl, {
        method: 'POST',
        headers: buildSupabaseHeaders({
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify({
          p_name: cleanName,
          p_score: cleanScore,
          p_mazes: cleanMazes,
          p_gifts: cleanGifts,
        }),
      });

      if (rpcRes.ok) {
        const rpcData = await rpcRes.json();
        const savedEntry = normalizeEntry(Array.isArray(rpcData) ? rpcData[0] : rpcData);
        const { entries } = await fetchLeaderboard();
        let outcome = 'inserted';
        if (previousBest) {
          outcome = cleanScore > previousBest.score ? 'updated' : 'kept-higher';
        }
        return { entry: savedEntry, entries, source: 'cloud', outcome };
      }

      // Fallback if SQL RPC hasn't been added yet: prevent inserting duplicates when score isn't higher
      if (rpcRes.status === 404) {
        if (previousBest && cleanScore <= previousBest.score) {
          const { entries } = await fetchLeaderboard();
          return { entry: previousBest, entries, source: 'cloud', outcome: 'kept-higher' };
        }

        const insertUrl = `${SUPABASE_URL}/rest/v1/${TABLE_NAME}`;
        const insertRes = await fetch(insertUrl, {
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
        if (!insertRes.ok) throw new Error(`HTTP ${insertRes.status}`);
        const inserted = await insertRes.json();
        const savedEntry = normalizeEntry(Array.isArray(inserted) ? inserted[0] : inserted);
        const { entries } = await fetchLeaderboard();
        return {
          entry: savedEntry,
          entries,
          source: 'cloud',
          outcome: previousBest ? 'updated' : 'inserted',
        };
      }

      throw new Error(`HTTP ${rpcRes.status}`);
    } catch {
      // Fall through to local persistence so player's score isn't lost on network failure
    }
  }

  const localResult = upsertLocalEntry({
    name: cleanName,
    score: cleanScore,
    mazesCleared: cleanMazes,
    giftsCollected: cleanGifts,
  });

  return {
    ...localResult,
    source: isCloudLeaderboardEnabled() ? 'local-fallback' : 'local',
  };
}
