const LOCAL_STORAGE_KEY = 'reach_jahana_leaderboard_v1';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
  ?.trim()
  .replace(/\/rest\/v1\/?$/i, '')
  .replace(/\/+$/, '');
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
const TABLE_NAME = 'reach_jahana_scores';

export function isCloudLeaderboardEnabled() {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

function normalizeSide(side) {
  return String(side || '').trim().toLowerCase() === 'bride' ? 'bride' : 'groom';
}

function normalizeEntry(entry) {
  return {
    id: entry.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: String(entry.name || 'Guest').trim().slice(0, 24) || 'Guest',
    side: normalizeSide(entry.side),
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
export function dedupeAllLeaderboard(entries) {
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
  return sortEntries(bestByName.values());
}

export function calculateTeamTotals(entries) {
  let groom = 0;
  let bride = 0;
  let groomPlayers = 0;
  let bridePlayers = 0;

  for (const entry of entries) {
    if (entry.side === 'bride') {
      bride += entry.score;
      bridePlayers += 1;
    } else {
      groom += entry.score;
      groomPlayers += 1;
    }
  }

  return { groom, bride, groomPlayers, bridePlayers };
}

function readLocalLeaderboard() {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return dedupeAllLeaderboard(parsed);
  } catch {
    return [];
  }
}

function writeLocalLeaderboard(entries) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(dedupeAllLeaderboard(entries)));
  } catch {
    // Ignore storage quota errors
  }
}

function upsertLocalEntry({ name, side, score, mazesCleared, giftsCollected }) {
  const existingList = readLocalLeaderboard();
  const key = name.trim().toLowerCase();
  const matchIdx = existingList.findIndex((item) => item.name.trim().toLowerCase() === key);

  if (matchIdx !== -1) {
    const existing = existingList[matchIdx];
    if (score <= existing.score) {
      return {
        entry: existing,
        entries: existingList,
        teamTotals: calculateTeamTotals(existingList),
        outcome: 'kept-higher',
      };
    }
    const updatedEntry = normalizeEntry({
      id: existing.id,
      name,
      side,
      score,
      mazesCleared,
      giftsCollected,
      createdAt: new Date().toISOString(),
    });
    const next = [...existingList];
    next[matchIdx] = updatedEntry;
    const allSorted = dedupeAllLeaderboard(next);
    writeLocalLeaderboard(allSorted);
    return {
      entry: updatedEntry,
      entries: allSorted,
      teamTotals: calculateTeamTotals(allSorted),
      outcome: 'updated',
    };
  }

  const newEntry = normalizeEntry({ name, side, score, mazesCleared, giftsCollected });
  const allSorted = dedupeAllLeaderboard([...existingList, newEntry]);
  writeLocalLeaderboard(allSorted);
  return {
    entry: newEntry,
    entries: allSorted,
    teamTotals: calculateTeamTotals(allSorted),
    outcome: 'inserted',
  };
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

async function fetchCloudRowsWithSideFallback() {
  const withSideUrl = `${SUPABASE_URL}/rest/v1/${TABLE_NAME}?select=id,name,side,score,mazes_cleared,gifts_collected,created_at&order=score.desc,created_at.asc&limit=500`;
  const res = await fetch(withSideUrl, { headers: buildSupabaseHeaders() });
  if (res.ok) return res.json();

  // Graceful fallback before the SQL migration adds the `side` column
  if (res.status === 400) {
    const legacyUrl = `${SUPABASE_URL}/rest/v1/${TABLE_NAME}?select=id,name,score,mazes_cleared,gifts_collected,created_at&order=score.desc,created_at.asc&limit=500`;
    const legacyRes = await fetch(legacyUrl, { headers: buildSupabaseHeaders() });
    if (legacyRes.ok) return legacyRes.json();
  }
  throw new Error(`HTTP ${res.status}`);
}

export async function fetchLeaderboard() {
  if (isCloudLeaderboardEnabled()) {
    try {
      const rows = await fetchCloudRowsWithSideFallback();
      const allDeduped = dedupeAllLeaderboard(Array.isArray(rows) ? rows : []);
      writeLocalLeaderboard(allDeduped);
      return {
        entries: allDeduped,
        teamTotals: calculateTeamTotals(allDeduped),
        source: 'cloud',
      };
    } catch {
      const localAll = readLocalLeaderboard();
      return {
        entries: localAll,
        teamTotals: calculateTeamTotals(localAll),
        source: 'local-fallback',
      };
    }
  }

  const localAll = readLocalLeaderboard();
  return {
    entries: localAll,
    teamTotals: calculateTeamTotals(localAll),
    source: 'local',
  };
}

export async function findExistingScoreByName(name) {
  const cleanName = String(name || '').trim().slice(0, 24);
  if (!cleanName) return null;

  const key = cleanName.toLowerCase();
  if (isCloudLeaderboardEnabled()) {
    try {
      const rows = await fetchCloudRowsWithSideFallback();
      const deduped = dedupeAllLeaderboard(Array.isArray(rows) ? rows : []);
      return deduped.find((r) => r.name.trim().toLowerCase() === key) || null;
    } catch {
      // Fall back to local lookup if offline
    }
  }

  return readLocalLeaderboard().find((r) => r.name.trim().toLowerCase() === key) || null;
}

export async function submitLeaderboardScore({ name, side, score, mazesCleared, giftsCollected }) {
  const cleanName = String(name || '').trim().slice(0, 24);
  if (!cleanName) {
    throw new Error('Please enter your name.');
  }

  const cleanSide = normalizeSide(side);
  const cleanScore = Math.max(0, Math.floor(Number(score) || 0));
  const cleanMazes = Math.max(0, Math.floor(Number(mazesCleared) || 0));
  const cleanGifts = Math.max(0, Math.floor(Number(giftsCollected) || 0));

  if (isCloudLeaderboardEnabled()) {
    try {
      const previousBest = await findExistingScoreByName(cleanName);

      // Prefer atomic Postgres upsert RPC (only overwrites when new score > existing score)
      const rpcUrl = `${SUPABASE_URL}/rest/v1/rpc/submit_wedding_maze_score`;
      const rpcRes = await fetch(rpcUrl, {
        method: 'POST',
        headers: buildSupabaseHeaders({
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify({
          p_name: cleanName,
          p_side: cleanSide,
          p_score: cleanScore,
          p_mazes: cleanMazes,
          p_gifts: cleanGifts,
        }),
      });

      if (rpcRes.ok) {
        const rpcData = await rpcRes.json();
        const savedEntry = normalizeEntry(Array.isArray(rpcData) ? rpcData[0] : rpcData);
        const { entries, teamTotals } = await fetchLeaderboard();
        let outcome = 'inserted';
        if (previousBest) {
          outcome = cleanScore > previousBest.score ? 'updated' : 'kept-higher';
        }
        return { entry: savedEntry, entries, teamTotals, source: 'cloud', outcome };
      }

      // Fallback if SQL RPC hasn't been added yet
      if (rpcRes.status === 404) {
        if (previousBest && cleanScore <= previousBest.score) {
          const { entries, teamTotals } = await fetchLeaderboard();
          return { entry: previousBest, entries, teamTotals, source: 'cloud', outcome: 'kept-higher' };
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
            side: cleanSide,
            score: cleanScore,
            mazes_cleared: cleanMazes,
            gifts_collected: cleanGifts,
          }),
        });
        if (!insertRes.ok) throw new Error(`HTTP ${insertRes.status}`);
        const inserted = await insertRes.json();
        const savedEntry = normalizeEntry(Array.isArray(inserted) ? inserted[0] : inserted);
        const { entries, teamTotals } = await fetchLeaderboard();
        return {
          entry: savedEntry,
          entries,
          teamTotals,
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
    side: cleanSide,
    score: cleanScore,
    mazesCleared: cleanMazes,
    giftsCollected: cleanGifts,
  });

  return {
    ...localResult,
    source: isCloudLeaderboardEnabled() ? 'local-fallback' : 'local',
  };
}
