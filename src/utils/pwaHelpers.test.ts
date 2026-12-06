import test from 'node:test';
import assert from 'node:assert/strict';
import { detectPWAPlatform } from './pwaHelpers';

test('detectPWAPlatform identifies iOS Chrome (CriOS), iOS Safari, Android Chrome, and standalone mode', () => {
  const iosChrome = detectPWAPlatform(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.108 Mobile/15E148 Safari/604.1',
    5,
    false,
    false
  );
  assert.equal(iosChrome.isIOS, true);
  assert.equal(iosChrome.isIOSChrome, true);
  assert.equal(iosChrome.isAndroid, false);
  assert.equal(iosChrome.isStandalone, false);

  const iosSafari = detectPWAPlatform(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    5,
    false,
    false
  );
  assert.equal(iosSafari.isIOS, true);
  assert.equal(iosSafari.isIOSChrome, false);
  assert.equal(iosSafari.isAndroid, false);

  const androidChrome = detectPWAPlatform(
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    5,
    false,
    false
  );
  assert.equal(androidChrome.isIOS, false);
  assert.equal(androidChrome.isAndroid, true);
  assert.equal(androidChrome.isStandalone, false);

  const standaloneMode = detectPWAPlatform(
    'Mozilla/5.0 (Linux; Android 14; Pixel 8)',
    5,
    true,
    false
  );
  assert.equal(standaloneMode.isStandalone, true);
});
