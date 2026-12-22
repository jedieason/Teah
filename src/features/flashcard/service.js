import { database, auth, ref, get, runTransaction } from '../../services/firebase.js';
import { storage, enqueue, flushOutbox, registerOutboxHandler } from '../../services/outbox.js';
import { mergeStudy, prepareDeck, hydrateSession, id } from './model.js';
import { generationRequest, parseGeneratedDeck } from './generation.js';
import { editingBatches, editingRequest, parseEditedBatch } from './editing.js';
const owner = () => {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('請先登入。');
    return uid;
};
const ensure = uid => { if (uid !== auth.currentUser?.uid) throw new Error('帳戶已切換，請重新開啟 Flashcard。'); };
const cache = (uid, key, value) => storage('cache', 'put', { id: `flashcard:${uid}:${key}`, uid, value });
const readCache = async (uid, key) => (await storage('cache', 'get', `flashcard:${uid}:${key}`))?.value;
const status = detail => window.dispatchEvent(new CustomEvent('flashcard-sync', { detail }));
const pending = async uid => (await storage('outbox', 'getAll')).filter(i => i.uid === uid && i.kind === 'flashcard').sort((a, b) => a.createdAt - b.createdAt);
registerOutboxHandler('flashcard', async item => {
    const { uid, payload: p } = item; ensure(uid);
    try {
        if (p.op === 'deck') {
            const path = ref(database, `flashcard/${uid}/sets/${p.deck.id}`);
            await get(path); ensure(uid);
            let nextRevision = p.deck.revision || 1;
            let nextUpdatedAt = p.deck.updatedAt || Date.now();
            const result = await runTransaction(path, previous => {
                if (previous?.operations?.[item.id]) return;
                nextRevision = Math.max(previous?.revision || 0, p.deck.revision || 1);
                nextUpdatedAt = Math.max(previous?.updatedAt || 0, p.deck.updatedAt || Date.now());
                return {
                    ...p.deck,
                    revision: nextRevision,
                    updatedAt: nextUpdatedAt,
                    operations: { ...previous?.operations, [item.id]: true }
                };
            }, { applyLocally: false });
            const finalDeck = result.snapshot.val() || { ...p.deck, revision: nextRevision, updatedAt: nextUpdatedAt };
            const cachedDecks = await readCache(uid, 'sets') || {};
            if (cachedDecks[p.deck.id] && !cachedDecks[p.deck.id].deletedAt) {
                cachedDecks[p.deck.id] = { ...cachedDecks[p.deck.id], revision: finalDeck.revision, updatedAt: finalDeck.updatedAt };
                await cache(uid, 'sets', cachedDecks);
            }
            const publicPath = ref(database, `flashcard/publicSets/${p.deck.id}`);
            if (p.deck.isPublic && !p.deck.deletedAt) {
                const publicDeck = {
                    ...p.deck,
                    revision: finalDeck.revision,
                    updatedAt: finalDeck.updatedAt,
                    authorId: p.deck.authorId || uid
                };
                await runTransaction(publicPath, previous => {
                    if (previous?.operations?.[item.id]) return;
                    return { ...publicDeck, operations: { ...previous?.operations, [item.id]: true } };
                }, { applyLocally: false });
            } else {
                try {
                    const snap = await get(publicPath);
                    if (snap.exists() && snap.val()?.authorId === uid) {
                        await runTransaction(publicPath, () => null, { applyLocally: false });
                    }
                } catch {}
            }
        } else {
            const userDeck = (await get(ref(database, `flashcard/${uid}/sets/${p.deckId}`))).val();
            const deck = userDeck || (await get(ref(database, `flashcard/publicSets/${p.deckId}`)).catch(() => null))?.val();
            ensure(uid);
            if (!deck || deck.deletedAt) return; // A deleted set must never be recreated by late queued answers.
            await runTransaction(ref(database, `flashcard/${uid}/study/${p.deckId}`), previous => {
                const value = mergeStudy(previous, p.event, p.session);
                if (p.session && p.session.deckRevision !== deck.revision && value.sessions?.[p.session.mode]?.id === p.session.id) delete value.sessions[p.session.mode];
                return value;
            }, { applyLocally: false });
        }
        status({ uid, saved: true, deckId: p.deckId || p.deck.id });
    } catch (error) {
        status({ uid, error: /permission/i.test(error.code || error.message) ? 'Firebase 尚未允許 Flashcard 存取；資料已保存在此裝置，套用規則後可重試同步。' : '資料已保存在此裝置，連線恢復後會重試同步。', conflict: false, deckId: p.deckId || p.deck?.id });
        throw error;
    }
});
const DECKS_TTL_MS = 30000;
const STUDY_TTL_MS = 30000;
let lastDecksSync = { uid: null, at: 0, decks: null, pending: 0 };
let inFlightDecks = { uid: null, promise: null };
const lastStudySync = new Map();
const inFlightStudy = new Map();

function applyPendingDecks(userDecks, publicDecks, items) {
    for (const item of items) {
        if (item.payload.op === 'deck') {
            const d = item.payload.deck;
            userDecks[d.id] = d;
            if (d.isPublic && !d.deletedAt) publicDecks[d.id] = d;
            else delete publicDecks[d.id];
        }
    }
    return { ...publicDecks, ...userDecks };
}

export async function loadCachedDecks() {
    const uid = auth.currentUser?.uid;
    if (uid) {
        const [cachedUser, cachedPublic, items] = await Promise.all([
            readCache(uid, 'sets'),
            readCache(uid, 'publicSets'),
            pending(uid)
        ]);
        ensure(uid);
        const userDecks = { ...(cachedUser || {}) };
        const publicDecks = { ...(cachedPublic || {}) };
        const combined = applyPendingDecks(userDecks, publicDecks, items);
        return { decks: combined, remote: false, error: '', pending: items.length };
    }
    const publicDecks = await readCache('public', 'publicSets') || {};
    return { decks: { ...publicDecks }, remote: false, error: '', pending: 0 };
}

export async function loadDecks({ force = false } = {}) {
    const uid = auth.currentUser?.uid || null;
    if (!force && lastDecksSync.uid === uid && lastDecksSync.decks && Date.now() - lastDecksSync.at < DECKS_TTL_MS) {
        if (!uid) return { decks: { ...lastDecksSync.decks }, remote: true, error: '', pending: 0 };
        const items = await pending(uid);
        ensure(uid);
        const userDecks = { ...(await readCache(uid, 'sets') || {}) };
        const publicDecks = { ...(await readCache(uid, 'publicSets') || {}) };
        const combined = applyPendingDecks(userDecks, publicDecks, items);
        return { decks: combined, remote: true, error: '', pending: items.length };
    }
    if (!force && inFlightDecks.promise && inFlightDecks.uid === uid) {
        return inFlightDecks.promise;
    }
    const run = (async () => {
        let userDecks = {}, publicDecks = {}, remote = false, error = '', items = [];
        if (uid) {
            const [cachedUser, cachedPublic, pendingItems] = await Promise.all([
                readCache(uid, 'sets'),
                readCache(uid, 'publicSets'),
                pending(uid)
            ]);
            ensure(uid);
            userDecks = { ...(cachedUser || {}) };
            publicDecks = { ...(cachedPublic || {}) };
            items = pendingItems;
            try {
                const [userSnap, publicSnap] = await Promise.all([
                    get(ref(database, `flashcard/${uid}/sets`)),
                    get(ref(database, 'flashcard/publicSets')).catch(() => null)
                ]);
                ensure(uid);
                if (userSnap) { userDecks = userSnap.val() || {}; remote = true; }
                if (publicSnap && publicSnap.exists()) { publicDecks = publicSnap.val() || {}; }
            } catch (e) { error = /permission/i.test(e.code || e.message) ? 'Firebase 尚未允許 Flashcard 存取；目前使用此裝置的資料。' : '目前使用此裝置的資料。'; }
            ensure(uid);
            items = await pending(uid); ensure(uid);
            const combined = applyPendingDecks(userDecks, publicDecks, items);
            await Promise.all([
                cache(uid, 'sets', userDecks),
                cache(uid, 'publicSets', publicDecks)
            ]);
            ensure(uid);
            if (remote) lastDecksSync = { uid, at: Date.now(), decks: combined, pending: items.length };
            return { decks: combined, remote, error, pending: items.length };
        } else {
            publicDecks = await readCache('public', 'publicSets') || {};
            try {
                const publicSnap = await get(ref(database, 'flashcard/publicSets')).catch(() => null);
                if (publicSnap && publicSnap.exists()) { publicDecks = publicSnap.val() || {}; remote = true; }
            } catch {}
            await cache('public', 'publicSets', publicDecks);
            if (remote) lastDecksSync = { uid: null, at: Date.now(), decks: publicDecks, pending: 0 };
            return { decks: { ...publicDecks }, remote, error, pending: 0 };
        }
    })();
    inFlightDecks = { uid, promise: run };
    try {
        return await run;
    } finally {
        if (inFlightDecks.promise === run) inFlightDecks = { uid: null, promise: null };
    }
}
export async function saveDeck(draft, previous) {
    const uid = owner(), user = auth.currentUser;
    const authorFields = {
        authorId: draft.authorId || previous?.authorId || uid,
        authorName: draft.authorName || previous?.authorName || user?.displayName || user?.email?.split('@')[0] || '使用者',
        authorPhoto: draft.authorPhoto ?? previous?.authorPhoto ?? user?.photoURL ?? ''
    };
    const deck = prepareDeck({ ...authorFields, ...draft }, previous), decks = await readCache(uid, 'sets') || {}; ensure(uid);
    // Queue first: a failed local storage operation must not falsely report a successful save.
    await enqueue('flashcard', uid, { op: 'deck', deck, baseRevision: previous?.revision || 0 }); ensure(uid);
    decks[deck.id] = deck;
    const publicDecks = await readCache(uid, 'publicSets') || {};
    if (deck.isPublic && !deck.deletedAt) publicDecks[deck.id] = deck;
    else delete publicDecks[deck.id];
    await Promise.all([
        cache(uid, 'sets', decks),
        cache(uid, 'publicSets', publicDecks)
    ]);
    lastDecksSync = { uid: null, at: 0, decks: null, pending: 0 };
    ensure(uid);
    return deck;
}
export async function changeDeleted(deck, deleted) {
    const uid = owner(), next = { ...deck, revision: deck.revision + 1, updatedAt: Date.now() };
    if (deleted) next.deletedAt = next.updatedAt; else delete next.deletedAt;
    await enqueue('flashcard', uid, { op: 'deck', deck: next, baseRevision: deck.revision }); ensure(uid);
    const [cachedDecks, cachedPublic] = await Promise.all([
        readCache(uid, 'sets'),
        readCache(uid, 'publicSets')
    ]);
    const decks = cachedDecks || {}; decks[deck.id] = next;
    const publicDecks = cachedPublic || {};
    if (next.isPublic && !deleted) publicDecks[next.id] = next;
    else delete publicDecks[next.id];
    await Promise.all([
        cache(uid, 'sets', decks),
        cache(uid, 'publicSets', publicDecks)
    ]);
    lastDecksSync = { uid: null, at: 0, decks: null, pending: 0 };
    return next;
}
export async function loadCachedStudy(deckId) {
    const uid = auth.currentUser?.uid;
    if (!uid) return (await readCache('public', `study:${deckId}`)) || {};
    const [cached, items] = await Promise.all([
        readCache(uid, `study:${deckId}`),
        pending(uid)
    ]);
    ensure(uid);
    let study = cached || {};
    for (const item of items) if (item.payload.op === 'study' && item.payload.deckId === deckId) study = mergeStudy(study, item.payload.event, item.payload.session);
    for (const [mode, session] of Object.entries(study.sessions || {})) study.sessions[mode] = hydrateSession(session);
    return study;
}
export async function loadStudy(deckId, { force = false } = {}) {
    const uid = auth.currentUser?.uid;
    if (!uid) return (await readCache('public', `study:${deckId}`)) || {};
    const cacheKey = `${uid}:${deckId}`;
    const recent = lastStudySync.get(cacheKey);
    if (!force && recent && Date.now() - recent < STUDY_TTL_MS) {
        return loadCachedStudy(deckId);
    }
    if (!force && inFlightStudy.has(cacheKey)) {
        return inFlightStudy.get(cacheKey);
    }
    const run = (async () => {
        let study = await readCache(uid, `study:${deckId}`) || {};
        let remote = false;
        try { const snapshot = await get(ref(database, `flashcard/${uid}/study/${deckId}`)); ensure(uid); study = snapshot.val() || {}; remote = true; } catch { /* Durable local snapshot and pending operations remain usable. */ }
        ensure(uid);
        for (const item of await pending(uid)) if (item.payload.op === 'study' && item.payload.deckId === deckId) study = mergeStudy(study, item.payload.event, item.payload.session);
        ensure(uid);
        for (const [mode, session] of Object.entries(study.sessions || {})) study.sessions[mode] = hydrateSession(session);
        await cache(uid, `study:${deckId}`, study);
        if (remote) lastStudySync.set(cacheKey, Date.now());
        return study;
    })();
    inFlightStudy.set(cacheKey, run);
    try {
        return await run;
    } finally {
        if (inFlightStudy.get(cacheKey) === run) inFlightStudy.delete(cacheKey);
    }
}
export async function saveStudy(deckId, study, event = null, session = null) {
    const uid = auth.currentUser?.uid;
    const next = mergeStudy(study, event, session);
    if (!uid) {
        await cache('public', `study:${deckId}`, next);
        return next;
    }
    ensure(uid);
    await enqueue('flashcard', uid, { op: 'study', deckId, event, session }); ensure(uid);
    await cache(uid, `study:${deckId}`, next); return next;
}
let lastEventAt = 0;
export const newEvent = (kind, fields = {}) => ({ id: id(), kind, at: (lastEventAt = Math.max(Date.now(), lastEventAt + 1)), ...fields });
export async function saveDraft(deckId, draft) { const uid = owner(); await cache(uid, `draft:${deckId || 'new'}`, draft); ensure(uid); }
export async function readDraft(deckId) { const uid = owner(), value = await readCache(uid, `draft:${deckId || 'new'}`); ensure(uid); return value; }
export async function clearDraft(deckId) { const uid = owner(); await storage('cache', 'delete', `flashcard:${uid}:draft:${deckId || 'new'}`); }
export async function discardConflicts(deckId) {
    const uid = owner();
    for (const item of await pending(uid)) if ((item.payload.deck?.id || item.payload.deckId) === deckId) await storage('outbox', 'delete', item.id);
    await storage('cache', 'delete', `flashcard:${uid}:study:${deckId}`);
    lastDecksSync = { uid: null, at: 0, decks: null, pending: 0 };
    lastStudySync.delete(`${uid}:${deckId}`);
    ensure(uid);
}
export { flushOutbox };

export async function generateDeck(sources, instructions, signal) {
    const text = await requestCardAI(generationRequest(sources, instructions), signal);
    return parseGeneratedDeck(text, sources);
}
async function requestCardAI(request, signal, editing = false) {
    const uid = owner();
    signal.throwIfAborted();
    let abortListener;
    try {
        console.log('[FlashcardGen] 正在自 Firebase 讀取 API_KEY...');
        const key = await Promise.race([get(ref(database, 'API_KEY')).then(s => s.val()), new Promise((_, reject) => {
            abortListener = () => reject(new DOMException('已取消生成。', 'AbortError'));
            signal.addEventListener('abort', abortListener, { once: true });
        })]); ensure(uid); signal.throwIfAborted();
        if (typeof key !== 'string' || !key.trim()) {
            console.error('[FlashcardGen] Firebase /API_KEY 為空或未設定');
            throw new Error('AI 服務尚未設定。');
        }
        console.log('[FlashcardGen] 正在呼叫 Gemini API...');
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=${encodeURIComponent(key)}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal
        }); ensure(uid); signal.throwIfAborted();
        if (!response.ok) {
            const errDetails = await response.text().catch(() => '');
            console.error('[FlashcardGen] Gemini API 回傳錯誤：', response.status, errDetails);
            throw new Error(response.status === 429 ? 'AI 使用量暫時達上限，請稍後重試。' : editing ? 'AI 暫時無法編輯字卡，請重試。' : 'AI 暫時無法生成字卡，請重試。');
        }
        const result = await response.json(), candidate = result.candidates?.[0]; ensure(uid); signal.throwIfAborted();
        if (candidate?.finishReason !== 'STOP') {
            console.error('[FlashcardGen] Gemini 未正常完成，finishReason:', candidate?.finishReason);
            throw new Error(editing ? '字卡未完整編輯，原內容未修改。' : '字卡未完整生成，請重試。');
        }
        return candidate.content?.parts?.filter(p => !p.thought).map(p => p.text || '').join('');
    } finally { signal.removeEventListener('abort', abortListener); }
}
export async function editDeckWithAI(draft, instructions, signal, onProgress) {
    const uid = owner(), batches = editingBatches(draft), cards = new Map(); let metadata;
    for (const [i, batch] of batches.entries()) {
        ensure(uid); signal.throwIfAborted(); onProgress?.(i + 1, batches.length);
        const controller = new AbortController(), cancel = () => controller.abort();
        signal.addEventListener('abort', cancel, { once: true });
        const timeout = setTimeout(cancel, 90000);
        try {
            const text = await requestCardAI(editingRequest(draft, batch, instructions, metadata), controller.signal, true);
            ensure(uid); signal.throwIfAborted();
            const edited = parseEditedBatch(text, batch, metadata);
            metadata ||= Object.fromEntries(['title', 'description', 'termLanguage', 'definitionLanguage'].map(k => [k, edited[k]]));
            edited.cards.forEach(c => cards.set(c.id, c));
        } finally { clearTimeout(timeout); signal.removeEventListener('abort', cancel); }
    }
    ensure(uid); signal.throwIfAborted();
    return { ...draft, ...metadata, cards: draft.cards.map(c => cards.get(c.id) || c) };
}
