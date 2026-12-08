export function getSupabaseServerConfig() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
  const serviceKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();

  return {
    url,
    serviceKey,
    isPublishableKey: serviceKey.startsWith('sb_publishable_'),
    enabled: Boolean(url && serviceKey),
  };
}

export async function supabaseServiceFetch(path, options = {}) {
  const { url, serviceKey, enabled } = getSupabaseServerConfig();
  if (!enabled) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY server environment variable.');
  }

  const authHeaders = {
    apikey: serviceKey,
    'Content-Type': 'application/json',
  };
  // Legacy service_role keys are JWTs (eyJ...); modern sb_secret_ keys use apikey only
  if (serviceKey.startsWith('eyJ')) {
    authHeaders.Authorization = `Bearer ${serviceKey}`;
  }

  const res = await fetch(`${url}/rest/v1/${path}`, {
    ...options,
    headers: {
      ...authHeaders,
      ...(options.headers || {}),
    },
  });

  return res;
}
