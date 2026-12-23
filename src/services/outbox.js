import { diagnostic } from './diagnostics.js';
// Durable, account-scoped queue. A record is removed only after server acknowledgement.
const dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open('teah-learning-v1', 1);
    request.onupgradeneeded = () => { for (const name of ['outbox', 'cache']) request.result.createObjectStore(name, { keyPath: 'id' }); };
    request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
});
export async function storage(store, action, value) {
    const db = await dbPromise;
    return new Promise((resolve, reject) => {
        const tx = db.transaction(store, action === 'get' || action === 'getAll' ? 'readonly' : 'readwrite');
        const request = tx.objectStore(store)[action](value);
        tx.oncomplete = () => resolve(request.result); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
    });
}
let handler, getUid, busy = false, activeFlush = null;
const handlers = new Map();
export function registerOutboxHandler(kind, send) { handlers.set(kind, send); }
const suspended = new Set();
export async function suspendAccount(uid) { suspended.add(uid); while (busy) await new Promise(resolve => setTimeout(resolve, 100)); }
export function resumeAccount(uid) { suspended.delete(uid); void flushOutbox(); }
export function installOutbox(uid, send) { getUid = uid; handler = send; window.addEventListener('online', flushOutbox); setInterval(flushOutbox, 30000); }
let lastQueuedAt = 0;
export async function enqueue(kind, uid, payload) {
    lastQueuedAt = Math.max(Date.now(), lastQueuedAt + 1);
    const item = { id: crypto.randomUUID(), kind, uid, payload, createdAt: lastQueuedAt };
    await storage('outbox', 'put', item);
    void flushOutbox();
    return item;
}
export async function flushOutbox() {
    if (activeFlush) return activeFlush;
    if (!getUid?.() || suspended.has(getUid())) return;
    busy = true;
    activeFlush = (async () => {
        try {
            while (getUid?.() && !suspended.has(getUid())) {
                const uid = getUid();
                const items = (await storage('outbox', 'getAll')).filter(i => i.uid === uid).sort((a, b) => a.createdAt - b.createdAt);
                window.dispatchEvent(new CustomEvent('sync-status', { detail: { pending: items.length } }));
                if (!items.length) break;
                const blockedKinds = new Set();
                let failed = false;
                let progressed = false;
                for (const item of items) {
                    if (item.uid !== getUid() || suspended.has(item.uid)) break;
                    if (blockedKinds.has(item.kind)) continue;
                    const start = performance.now();
                    try {
                        await (handlers.get(item.kind) || handler)(item);
                        diagnostic('sync-complete', { kind: item.kind, durationMs: Math.round(performance.now() - start) });
                        await storage('outbox', 'delete', item.id);
                        progressed = true;
                    } catch (error) {
                        failed = true; blockedKinds.add(item.kind);
                        window.dispatchEvent(new CustomEvent('sync-status', { detail: { error: error.code || 'sync-failed' } }));
                    }
                }
                const pending = (await storage('outbox', 'getAll')).filter(i => i.uid === getUid()).length;
                window.dispatchEvent(new CustomEvent('sync-status', { detail: { pending, error: failed ? 'sync-failed' : null } }));
                if (!pending || failed || !progressed) break;
            }
        } catch (error) {
            window.dispatchEvent(new CustomEvent('sync-status', { detail: { error: error.code || 'sync-failed' } }));
        } finally {
            busy = false;
            activeFlush = null;
        }
    })();
    return activeFlush;
}
export async function clearAccountCache(uid) {
    for (const store of ['outbox', 'cache']) for (const item of await storage(store, 'getAll')) if (item.uid === uid) await storage(store, 'delete', item.id);
}
