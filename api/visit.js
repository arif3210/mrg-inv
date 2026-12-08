import { createDailyVisitorHash, getClientIp } from './_lib/auth.js';
import { cleanText, decodeGeoHeader, isBotRequest, parseDeviceMetadata } from './_lib/deviceParser.js';
import { getSupabaseServerConfig, supabaseServiceFetch } from './_lib/supabase.js';

function normalizeReferrerHost(referrer) {
  if (typeof referrer !== 'string' || !referrer.trim()) return 'direct';
  try {
    const parsed = new URL(referrer);
    return cleanText(parsed.hostname.replace(/^www\./i, ''), 80, 'direct');
  } catch {
    return 'direct';
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const userAgent = String(req.headers['user-agent'] || '');
  if (isBotRequest(userAgent)) {
    return res.status(204).end();
  }

  const { enabled, isPublishableKey } = getSupabaseServerConfig();
  if (!enabled || isPublishableKey) {
    // Gracefully no-op if analytics secret key is missing or mistakenly set to sb_publishable_
    return res.status(202).json({ ok: false, skipped: 'analytics-not-configured' });
  }

  let body = {};
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
  } catch {
    body = {};
  }

  const rawRoute = cleanText(body.route, 40, '/');
  if (rawRoute.startsWith('/admin')) {
    return res.status(204).end();
  }

  const side = body.side === 'bride' ? 'bride' : 'groom';
  const parsed = parseDeviceMetadata(userAgent, body.clientHints || {});

  // Privacy-first: IP is hashed with a daily rotating HMAC salt and NEVER stored or logged
  const ip = getClientIp(req);
  const hashSecret =
    process.env.ADMIN_SESSION_SECRET?.trim() ||
    process.env.ADMIN_PASSWORD_HASH?.trim() ||
    'wedding-anon-salt';
  const visitorHash = createDailyVisitorHash(ip, userAgent, hashSecret);

  const payload = {
    visitor_hash: visitorHash,
    route: rawRoute,
    side,
    device_type: parsed.deviceType,
    device_brand: parsed.deviceBrand,
    device_model: parsed.deviceModel,
    os_name: parsed.osName,
    browser_name: parsed.browserName,
    screen_size: cleanText(body.screenSize, 24, null),
    language: cleanText(body.language, 24, null),
    timezone: cleanText(body.timezone, 64, null),
    country: decodeGeoHeader(req.headers['x-vercel-ip-country']),
    region: decodeGeoHeader(req.headers['x-vercel-ip-country-region']),
    city: decodeGeoHeader(req.headers['x-vercel-ip-city']),
    referrer_host: normalizeReferrerHost(body.referrer),
  };

  try {
    const dbRes = await supabaseServiceFetch('site_visitors', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(payload),
    });

    if (!dbRes.ok) {
      return res.status(502).json({ ok: false });
    }
    return res.status(204).end();
  } catch {
    return res.status(502).json({ ok: false });
  }
}
