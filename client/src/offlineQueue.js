/**
 * Full Offline-First cache and persistent FIFO mutation queue with temp-ID remapping.
 * Supports ALL system features offline:
 * - Public General Tally & Leaderboards (live local recalculation)
 * - Judge Score Sheet (scoring, per-contestant submit, personal summary)
 * - Facilitator Dashboard (Manual Tally points, Contestants, Teams/Churches)
 * - Admin Dashboard (Competitions, Criteria, Judges, Contestants, Formula, Lifecycle, Teams/Churches, Manual Tally, Facilitators)
 */

const CACHE_PREFIX = 'nsld_api_cache:';
const QUEUE_KEY = 'nsld_offline_queue_v1';
const TEMP_ID_KEY = 'nsld_offline_temp_id_v1';

function emit(name, detail = {}) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  }
}

export function nextTempId() {
  if (typeof window === 'undefined') return -Math.floor(Date.now() % 1000000);
  try {
    const prev = Number(window.localStorage.getItem(TEMP_ID_KEY) || '0');
    const next = prev < 0 ? prev - 1 : -1;
    window.localStorage.setItem(TEMP_ID_KEY, String(next));
    return next;
  } catch {
    return -Math.floor(Math.random() * 1000000) - 1;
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

export function enqueueMutation(method, path, body, tempId = null) {
  const queue = getOfflineQueue();
  queue.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    method,
    path,
    body,
    tempId,
    queuedAt: new Date().toISOString(),
  });
  setOfflineQueue(queue);
  return queue.length;
}

/** Replace any negative temp IDs in a path or JSON body using the server-assigned ID map. */
function remapTempIds(value, idMap) {
  if (!idMap.size) return value;
  if (typeof value === 'string') {
    let out = value;
    for (const [tempId, realId] of idMap.entries()) {
      out = out.replaceAll(String(tempId), String(realId));
    }
    return out;
  }
  if (typeof value === 'number') {
    return idMap.has(value) ? idMap.get(value) : value;
  }
  if (Array.isArray(value)) {
    return value.map((v) => remapTempIds(v, idMap));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const nk = idMap.has(Number(k)) ? String(idMap.get(Number(k))) : k;
      out[nk] = remapTempIds(v, idMap);
    }
    return out;
  }
  return value;
}

let syncingPromise = null;

/**
 * Replay all queued offline mutations in FIFO order against the server.
 * Automatically remaps offline-created temp IDs to real server IDs for subsequent operations.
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
    const idMap = new Map();

    while (remaining.length > 0) {
      const rawItem = remaining[0];
      const itemPath = remapTempIds(rawItem.path, idMap);
      const itemBody = rawItem.body !== undefined ? remapTempIds(rawItem.body, idMap) : undefined;

      const opts = { method: rawItem.method, credentials: 'include', headers: {} };
      if (itemBody !== undefined) {
        opts.headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(itemBody);
      }
      try {
        const res = await fetch(`/api${itemPath}`, opts);
        if (res.status === 401) {
          emit('auth:unauthorized');
          break;
        }
        if (res.status >= 500) {
          break;
        }
        if (res.ok && rawItem.tempId !== null && rawItem.tempId !== undefined) {
          const ct = res.headers.get('content-type') || '';
          if (ct.includes('application/json')) {
            const created = await res.json().catch(() => null);
            if (created && typeof created.id === 'number') {
              idMap.set(rawItem.tempId, created.id);
            }
          }
        }
        remaining.shift();
        synced++;
        setOfflineQueue(remaining);
      } catch {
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
