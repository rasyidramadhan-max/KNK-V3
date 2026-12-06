export interface PWAPlatformInfo {
  isIOS: boolean;
  isIOSChrome: boolean;
  isAndroid: boolean;
  isStandalone: boolean;
}

export function detectPWAPlatform(
  userAgent: string,
  maxTouchPoints = 0,
  isStandaloneDisplay = false,
  navigatorStandalone = false
): PWAPlatformInfo {
  const ua = (userAgent || '').toLowerCase();
  const isIPhoneIPad = /iphone|ipad|ipod/.test(ua);
  const isIPadDesktopMode = /macintosh/.test(ua) && maxTouchPoints > 1;
  const isIOS = isIPhoneIPad || isIPadDesktopMode;
  const isIOSChrome = isIOS && /crios/.test(ua);
  const isAndroid = !isIOS && /android/.test(ua);
  const isStandalone = Boolean(isStandaloneDisplay || navigatorStandalone);

  return {
    isIOS,
    isIOSChrome,
    isAndroid,
    isStandalone,
  };
}
