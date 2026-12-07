import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applySwUpdate,
  attachPeriodicSwUpdateCheck,
  dismissSwUpdate,
  getSwUpdateSnapshot,
  markSwUpdateAvailable,
  registerSwUpdateHandler,
  resetSwUpdateStateForTest,
  setSwReloadHandlerForTest,
  subscribeSwUpdate,
} from './swUpdate.ts';

test('swUpdate store tracks update availability, subscriptions, and dismissal', () => {
  resetSwUpdateStateForTest();
  const seen: Array<{ updateAvailable: boolean; isUpdating: boolean }> = [];
  const unsubscribe = subscribeSwUpdate((snap) => seen.push(snap));

  assert.deepEqual(getSwUpdateSnapshot(), { updateAvailable: false, isUpdating: false });

  markSwUpdateAvailable();
  assert.deepEqual(getSwUpdateSnapshot(), { updateAvailable: true, isUpdating: false });

  dismissSwUpdate();
  assert.deepEqual(getSwUpdateSnapshot(), { updateAvailable: false, isUpdating: false });

  unsubscribe();
  assert.equal(seen.length, 3);
});

test('applySwUpdate invokes registered updateSW(true) and sets isUpdating state', async () => {
  resetSwUpdateStateForTest();
  let calledWith: boolean | undefined;
  let fallbackReloaded = false;

  setSwReloadHandlerForTest(() => {
    fallbackReloaded = true;
  });

  registerSwUpdateHandler(async (reloadPage) => {
    calledWith = reloadPage;
  });

  markSwUpdateAvailable();
  await applySwUpdate({ fallbackTimeoutMs: 0 });

  assert.equal(calledWith, true);
  assert.equal(fallbackReloaded, false);
  assert.equal(getSwUpdateSnapshot().isUpdating, true);
});

test('applySwUpdate falls back to reload handler if updateSW throws or is absent', async () => {
  resetSwUpdateStateForTest();
  let reloads = 0;

  setSwReloadHandlerForTest(() => {
    reloads += 1;
  });

  await applySwUpdate({ fallbackTimeoutMs: 0 });
  assert.equal(reloads, 1);

  registerSwUpdateHandler(async () => {
    throw new Error('SW activation error');
  });
  await applySwUpdate({ fallbackTimeoutMs: 0 });
  assert.equal(reloads, 2);
});

test('attachPeriodicSwUpdateCheck marks update available immediately when waiting worker exists', () => {
  resetSwUpdateStateForTest();
  let updated = false;
  const cleanup = attachPeriodicSwUpdateCheck(
    {
      waiting: {} as ServiceWorker,
      update: async () => {
        updated = true;
      },
    },
    { intervalMs: 60_000 }
  );

  assert.equal(getSwUpdateSnapshot().updateAvailable, true);
  assert.equal(updated, false);
  cleanup();
});
