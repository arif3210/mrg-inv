import { isAuthenticatedRequest } from './_lib/auth.js';
import { getSupabaseServerConfig, supabaseServiceFetch } from './_lib/supabase.js';

function countTop(rows, getter, limit = 8) {
  const counts = new Map();
  for (const row of rows) {
    const label = getter(row) || 'Unknown';
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  res.setHeader('Cache-Control', 'no-store');

  if (!isAuthenticatedRequest(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const { enabled, isPublishableKey } = getSupabaseServerConfig();
  if (!enabled) {
    return res.status(503).json({
      error: 'Supabase service credentials are not configured.',
    });
  }

  if (isPublishableKey) {
    return res.status(503).json({
      error:
        'Wrong Supabase key configured: SUPABASE_SERVICE_ROLE_KEY is set to a publishable key (sb_publishable_...). Replace it with your Secret key (sb_secret_...) or Legacy service_role key.',
    });
  }

  try {
    const query =
      'site_visitors?select=id,visitor_hash,route,side,device_type,device_brand,device_model,os_name,browser_name,screen_size,language,timezone,country,region,city,referrer_host,created_at&order=created_at.desc&limit=1000';
    const dbRes = await supabaseServiceFetch(query, {
      headers: { Prefer: 'count=exact' },
    });

    if (!dbRes.ok) {
      let detail = '';
      try {
        const errJson = await dbRes.json();
        detail = errJson?.message || errJson?.error || '';
      } catch {
        detail = '';
      }
      return res.status(502).json({
        error: detail
          ? `Failed to load visitor analytics (Supabase ${dbRes.status}: ${detail})`
          : `Failed to load visitor analytics (Supabase HTTP ${dbRes.status}).`,
      });
    }

    const rows = await dbRes.json();
    const list = Array.isArray(rows) ? rows : [];

    // Parse exact total from Supabase Content-Range header (e.g. "0-999/1420")
    const contentRange = dbRes.headers.get('content-range') || '';
    const totalMatch = contentRange.match(/\/(\d+)$/);
    const totalVisits = totalMatch ? Number(totalMatch[1]) : list.length;

    const uniqueVisitors = new Set(list.map((r) => r.visitor_hash).filter(Boolean)).size;
    const groomVisits = list.filter((r) => r.side === 'groom').length;
    const brideVisits = list.filter((r) => r.side === 'bride').length;

    const summary = {
      totalVisits,
      sampledVisits: list.length,
      uniqueVisitors,
      groomVisits,
      brideVisits,
      topModels: countTop(list, (r) =>
        r.device_brand && r.device_brand !== 'Unknown' && !String(r.device_model).toLowerCase().includes(r.device_brand.toLowerCase())
          ? `${r.device_brand} ${r.device_model}`
          : r.device_model
      ),
      topDeviceTypes: countTop(list, (r) => r.device_type, 5),
      topBrowsers: countTop(list, (r) => r.browser_name, 6),
      topLocations: countTop(list, (r) => {
        const parts = [r.city, r.region, r.country].filter(Boolean);
        return parts.length > 0 ? parts.join(', ') : 'Unknown';
      }),
      topReferrers: countTop(list, (r) => r.referrer_host || 'direct', 6),
    };

    const recentVisitors = list.slice(0, 250).map(({ visitor_hash, ...safeRow }) => ({
      ...safeRow,
      visitorTag: visitor_hash ? visitor_hash.slice(0, 8) : null,
    }));

    return res.status(200).json({
      authenticated: true,
      summary,
      visitors: recentVisitors,
    });
  } catch {
    return res.status(502).json({ error: 'Database query failed.' });
  }
}
