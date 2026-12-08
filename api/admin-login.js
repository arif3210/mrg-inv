import {
  buildSessionCookie,
  createDailyVisitorHash,
  getClientIp,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
} from './_lib/auth.js';

const MAX_ATTEMPTS = 8;
const WINDOW_MS = 15 * 60 * 1000;
const attemptStore = new Map();

function getRateLimitKey(req) {
  const ip = getClientIp(req);
  const ua = String(req.headers['user-agent'] || '');
  return createDailyVisitorHash(ip, ua, process.env.ADMIN_SESSION_SECRET || 'rate-limit');
}

function isRateLimited(key) {
  const now = Date.now();
  const entry = attemptStore.get(key);
  if (!entry || now > entry.resetAt) {
    return false;
  }
  return entry.count >= MAX_ATTEMPTS;
}

function recordFailure(key) {
  const now = Date.now();
  const entry = attemptStore.get(key);
  if (!entry || now > entry.resetAt) {
    attemptStore.set(key, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export default async function handler(req, res) {
  if (req.method === 'DELETE') {
    res.setHeader('Set-Cookie', buildSessionCookie(req, '', 0));
    return res.status(200).json({ ok: true });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, DELETE');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const storedHash = process.env.ADMIN_PASSWORD_HASH?.trim();
  const sessionSecret = process.env.ADMIN_SESSION_SECRET?.trim();
  if (!storedHash || !sessionSecret) {
    return res.status(503).json({
      error: 'Admin credentials are not configured on the server.',
    });
  }

  const rateKey = getRateLimitKey(req);
  if (isRateLimited(rateKey)) {
    return res.status(429).json({
      error: 'Too many login attempts. Please wait a few minutes and try again.',
    });
  }

  let body = {};
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
  } catch {
    body = {};
  }

  const password = typeof body.password === 'string' ? body.password : '';
  const valid = verifyPassword(password, storedHash);

  if (!valid) {
    recordFailure(rateKey);
    await new Promise((r) => setTimeout(r, 450));
    return res.status(401).json({ error: 'Invalid password.' });
  }

  attemptStore.delete(rateKey);
  const token = signSessionToken(sessionSecret);
  res.setHeader('Set-Cookie', buildSessionCookie(req, token));
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({ ok: true });
}
