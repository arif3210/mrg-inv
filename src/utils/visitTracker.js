async function getSafeClientHints() {
  if (typeof navigator === 'undefined' || !navigator.userAgentData?.getHighEntropyValues) {
    return {};
  }
  try {
    const hints = await Promise.race([
      navigator.userAgentData.getHighEntropyValues(['model', 'platform', 'platformVersion']),
      new Promise((resolve) => setTimeout(() => resolve({}), 350)),
    ]);
    return {
      model: typeof hints?.model === 'string' ? hints.model : '',
      platform: typeof hints?.platform === 'string' ? hints.platform : '',
      platformVersion: typeof hints?.platformVersion === 'string' ? hints.platformVersion : '',
    };
  } catch {
    return {};
  }
}

export async function trackVisit({ route, side }) {
  if (typeof window === 'undefined') return;
  if (!route || route.startsWith('/admin')) return;

  const sessionKey = `wedding_visit_logged:${route}:${side}`;
  try {
    if (sessionStorage.getItem(sessionKey)) return;
    sessionStorage.setItem(sessionKey, '1');
  } catch {
    // Ignore storage access errors in private browsing
  }

  try {
    const clientHints = await getSafeClientHints();
    const timezone = Intl.DateTimeFormat?.().resolvedOptions?.().timeZone || '';
    const screenSize =
      window.screen?.width && window.screen?.height
        ? `${window.screen.width}x${window.screen.height}`
        : '';

    await fetch('/api/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        route,
        side,
        clientHints,
        screenSize,
        language: navigator.language || '',
        timezone,
        referrer: document.referrer || '',
      }),
    });
  } catch {
    // Analytics must never interrupt the wedding invitation
  }
}
