const BOT_UA_PATTERN =
  /bot|crawler|spider|slurp|facebookexternalhit|WhatsApp\/|TelegramBot|Discordbot|vercel-screenshot|HeadlessChrome|Lighthouse/i;

export function isBotRequest(userAgent = '') {
  return !userAgent || BOT_UA_PATTERN.test(userAgent);
}

export function cleanText(value, maxLen = 80, fallback = 'Unknown') {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
  return trimmed || fallback;
}

export function decodeGeoHeader(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    return decodeURIComponent(value).trim().slice(0, 80) || null;
  } catch {
    return value.trim().slice(0, 80) || null;
  }
}

export function inferBrandFromModelOrUa(model, ua) {
  const text = `${model || ''} ${ua || ''}`.toLowerCase();
  if (/\biphone\b|\bipad\b|\bmacintosh\b|\bmac os\b/.test(text)) return 'Apple';
  if (/\bsamsung\b|\bsm-[a-z0-9]+|\bgt-[a-z0-9]+|\bgalaxy\b/.test(text)) return 'Samsung';
  if (/\bpixel\b/.test(text)) return 'Google';
  if (/\bredmi\b|\bpoco\b|\bmi\b|\bxiaomi\b|\bm2\d{3}|\b2\d{6}[a-z]/.test(text)) return 'Xiaomi';
  if (/\boneplus\b|\bcph\d+|\ble\d{4}|\bne\d{4}|\bkb\d{4}/.test(text)) return 'OnePlus';
  if (/\brealme\b|\brmx\d+/.test(text)) return 'Realme';
  if (/\bvivo\b|\biqoo\b|\bv\d{4}/.test(text)) return 'Vivo';
  if (/\boppo\b/.test(text)) return 'OPPO';
  if (/\bmoto\b|\bmotorola\b/.test(text)) return 'Motorola';
  if (/\bnothing\b|\ba0\d{2}/.test(text)) return 'Nothing';
  if (/\bhuawei\b|\bhonor\b/.test(text)) return 'Huawei';
  if (/\bnokia\b/.test(text)) return 'Nokia';
  if (/\bwindows\b/.test(text)) return 'Windows PC';
  return 'Unknown';
}

export function parseDeviceMetadata(userAgent = '', clientHints = {}) {
  const ua = String(userAgent || '');

  // Device type
  let deviceType = 'Desktop';
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) {
    deviceType = 'Tablet';
  } else if (/Mobile|iPhone|iPod|Android.*Mobile|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    deviceType = 'Mobile';
  }

  // OS
  let osName = 'Unknown';
  const iosMatch = ua.match(/(?:iPhone|CPU)(?: iPhone)? OS (\d+[_\d]*)/i);
  const ipadMatch = ua.match(/iPad; CPU OS (\d+[_\d]*)/i);
  const androidMatch = ua.match(/Android\s+([\d.]+)/i);
  if (iosMatch || /iPhone|iPod/i.test(ua)) {
    const ver = (iosMatch?.[1] || '').replace(/_/g, '.');
    osName = ver ? `iOS ${ver}` : 'iOS';
  } else if (ipadMatch || /iPad/i.test(ua)) {
    const ver = (ipadMatch?.[1] || '').replace(/_/g, '.');
    osName = ver ? `iPadOS ${ver}` : 'iPadOS';
  } else if (androidMatch || /Android/i.test(ua)) {
    const hintVer = cleanText(clientHints.platformVersion, 16, '');
    const ver = androidMatch?.[1] || (hintVer && !hintVer.startsWith('0') ? hintVer : '');
    osName = ver ? `Android ${ver}` : 'Android';
  } else if (/Windows NT/i.test(ua)) {
    osName = 'Windows';
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    osName = 'macOS';
  } else if (/Linux/i.test(ua)) {
    osName = 'Linux';
  }

  // Browser / In-app WebView
  let browserName = 'Unknown';
  if (/WhatsApp/i.test(ua)) browserName = 'WhatsApp In-App';
  else if (/Instagram/i.test(ua)) browserName = 'Instagram In-App';
  else if (/FBAN|FBAV/i.test(ua)) browserName = 'Facebook In-App';
  else if (/Snapchat/i.test(ua)) browserName = 'Snapchat In-App';
  else if (/EdgA?|EdgiOS/i.test(ua)) browserName = 'Edge';
  else if (/SamsungBrowser/i.test(ua)) browserName = 'Samsung Internet';
  else if (/OPR|Opera/i.test(ua)) browserName = 'Opera';
  else if (/CriOS/i.test(ua)) browserName = 'Chrome (iOS)';
  else if (/FxiOS|Firefox/i.test(ua)) browserName = 'Firefox';
  else if (/Chrome/i.test(ua) && !/Edg/i.test(ua)) browserName = 'Chrome';
  else if (/Safari/i.test(ua) && !/Chrome/i.test(ua)) browserName = 'Safari';

  // Model (Chromium Client Hints first, then UA token fallback)
  let deviceModel = cleanText(clientHints.model, 64, '');
  if (!deviceModel) {
    if (/iPhone/i.test(ua)) {
      deviceModel = 'iPhone';
    } else if (/iPad/i.test(ua)) {
      deviceModel = 'iPad';
    } else {
      const androidModelMatch = ua.match(/Android[^;)]*;\s*([^;)]+?)(?:\s+Build\/|\))/i);
      const token = androidModelMatch?.[1]?.trim();
      if (token && token !== 'K' && !/^(wv|Mobile|Linux)$/i.test(token)) {
        deviceModel = cleanText(token, 64, 'Android Device');
      } else if (/Android/i.test(ua)) {
        deviceModel = 'Android Device';
      } else if (/Macintosh/i.test(ua)) {
        deviceModel = 'Mac';
      } else if (/Windows/i.test(ua)) {
        deviceModel = 'Windows PC';
      } else {
        deviceModel = deviceType;
      }
    }
  }

  const deviceBrand = inferBrandFromModelOrUa(deviceModel, ua);

  return {
    deviceType,
    deviceBrand,
    deviceModel,
    osName,
    browserName,
  };
}
