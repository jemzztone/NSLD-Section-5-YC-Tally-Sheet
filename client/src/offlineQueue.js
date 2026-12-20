/**
 * Offline-first cache and persistent FIFO mutation queue for the NSLD Tally Sheet PWA.
 * - Caches all successful GET /api/* responses in localStorage so every page loads offline.
 * - Queues non-auth mutations (POST/PUT/PATCH/DELETE) when offline and replays them in order
 *   the moment internet reconnects.
 */

const CACHE_PREFIX = 'nsld_api_cache:';
const QUEUE_KEY = 'nsld_offline_queue_v1';

function emit(name, detail = {}) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  }
}

export function isOfflineError(err) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!err) return false;
  return err instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(String(err.message || ''));
}

export function saveCachedGet(path, data) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CACHE_PREFIX + path, JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    // Ignore quota errors
  }
}

export function loadCachedGet(path) {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CACHE_PREFIX + path);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.data ?? null;
  } catch {
    return null;
  }
}

export function clearPrivateCache() {
  if (typeof window === 'undefined') return;
  try {
    const toRemove = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(CACHE_PREFIX) && !k.startsWith(`${CACHE_PREFIX}/public/`)) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) window.localStorage.removeItem(k);
  } catch {
    // Ignore
  }
}

export function getOfflineQueue() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function setOfflineQueue(items) {
  if (typeof window === 'undefined') return;
  try {
    if (!items.length) window.localStorage.removeItem(QUEUE_KEY);
    else window.localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Ignore
  }
  emit('offline:queue-change', { count: items.length });
}

export function enqueueMutation(method, path, body) {
  const queue = getOfflineQueue();
  queue.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    method,
    path,
    body,
    queuedAt: new Date().toISOString(),
  });
  setOfflineQueue(queue);
  return queue.length;
}

let syncingPromise = null;

/**
 * Replay all queued offline mutations in FIFO order against the server.
 * Stops if the connection drops again; drops permanently rejected 4xx items with a warning.
 */
export async function syncOfflineQueue() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return { synced: 0, remaining: getOfflineQueue().length };
  if (syncingPromise) return syncingPromise;

  syncingPromise = (async () => {
    const queue = getOfflineQueue();
    if (!queue.length) return { synced: 0, remaining: 0 };

    emit('offline:sync-start', { count: queue.length });
    let synced = 0;
    const remaining = [...queue];

    while (remaining.length > 0) {
      const item = remaining[0];
      const opts = { method: item.method, credentials: 'include', headers: {} };
      if (item.body !== undefined) {
        opts.headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(item.body);
      }
      try {
        const res = await fetch(`/api${item.path}`, opts);
        if (res.status === 401) {
          // Session expired — stop syncing so user can sign in again without losing queue.
          emit('auth:unauthorized');
          break;
        }
        if (res.status >= 500) {
          // Transient server error — keep in queue to retry later.
          break;
        }
        // 2xx or deterministic 4xx (e.g. already submitted): remove from queue.
        remaining.shift();
        synced++;
        setOfflineQueue(remaining);
      } catch {
        // Network dropped mid-sync — keep remaining items.
        break;
      }
    }

    emit('offline:sync-done', { synced, remaining: remaining.length });
    return { synced, remaining: remaining.length };
  })().finally(() => {
    syncingPromise = null;
  });

  return syncingPromise;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    syncOfflineQueue();
  });
}
