export interface SwUpdateSnapshot {
  updateAvailable: boolean;
  isUpdating: boolean;
}

export type UpdateSWFn = (reloadPage?: boolean) => Promise<void>;

export interface SwRegistrationLike {
  waiting?: ServiceWorker | null;
  update: () => Promise<unknown>;
}

const listeners = new Set<(snapshot: SwUpdateSnapshot) => void>();

let currentSnapshot: SwUpdateSnapshot = {
  updateAvailable: false,
  isUpdating: false,
};

let registeredUpdateSW: UpdateSWFn | null = null;
let reloadFn: () => void = () => {
  if (typeof window !== 'undefined') {
    window.location.reload();
  }
};

function emit(): void {
  const copy = { ...currentSnapshot };
  listeners.forEach((listener) => listener(copy));
}

export function getSwUpdateSnapshot(): SwUpdateSnapshot {
  return { ...currentSnapshot };
}

export function subscribeSwUpdate(listener: (snapshot: SwUpdateSnapshot) => void): () => void {
  listeners.add(listener);
  listener({ ...currentSnapshot });
  return () => {
    listeners.delete(listener);
  };
}

export function registerSwUpdateHandler(updateSW: UpdateSWFn): void {
  registeredUpdateSW = updateSW;
}

export function markSwUpdateAvailable(updateSW?: UpdateSWFn): void {
  if (updateSW) {
    registeredUpdateSW = updateSW;
  }
  currentSnapshot = {
    updateAvailable: true,
    isUpdating: false,
  };
  emit();
}

export function dismissSwUpdate(): void {
  currentSnapshot = {
    updateAvailable: false,
    isUpdating: false,
  };
  emit();
}

export function setSwReloadHandlerForTest(fn: () => void): void {
  reloadFn = fn;
}

export function resetSwUpdateStateForTest(): void {
  registeredUpdateSW = null;
  currentSnapshot = {
    updateAvailable: false,
    isUpdating: false,
  };
  reloadFn = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };
  emit();
}

export async function applySwUpdate(options?: { fallbackTimeoutMs?: number }): Promise<void> {
  currentSnapshot = {
    updateAvailable: true,
    isUpdating: true,
  };
  emit();

  const fallbackMs = options?.fallbackTimeoutMs ?? 1500;
  let safetyTimer: ReturnType<typeof setTimeout> | null = null;

  if (fallbackMs > 0) {
    safetyTimer = setTimeout(() => {
      reloadFn();
    }, fallbackMs);
  }

  try {
    if (registeredUpdateSW) {
      await registeredUpdateSW(true);
    } else {
      reloadFn();
    }
  } catch {
    if (safetyTimer !== null) {
      clearTimeout(safetyTimer);
    }
    reloadFn();
  }
}

export function attachPeriodicSwUpdateCheck(
  registration: SwRegistrationLike | undefined,
  options?: { intervalMs?: number }
): () => void {
  if (!registration || typeof registration.update !== 'function') {
    return () => {};
  }

  const checkNow = () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return;
    }
    void registration.update().catch(() => {
      // ignore transient network check failures while offline
    });
  };

  if (registration.waiting) {
    markSwUpdateAvailable();
  }

  const intervalMs = options?.intervalMs ?? 60_000;
  const intervalId =
    typeof window !== 'undefined' ? window.setInterval(checkNow, intervalMs) : null;

  const handleVisibility = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      checkNow();
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibility);
  }

  return () => {
    if (intervalId !== null && typeof window !== 'undefined') {
      window.clearInterval(intervalId);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibility);
    }
  };
}
