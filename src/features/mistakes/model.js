import { getArchivedBankKeys, isArchivedSource as isArchivedMistake, stripBankPrefixes } from '../../shared/banks.js';
import { isQuestionImage, normalizeQuestionOptions } from '../../shared/content.js';
import { normalizeQuestion } from '../learning/model.js';

// Pure helpers shared by the notebook, practice sessions and persistence.
export function quizLabel(key = '') {
    const clean = stripBankPrefixes(key).replace(/\.json$/, '');
    const parts = clean.split(/[｜|]/);
    return { subject: parts.length > 1 ? parts.shift() : '其他', title: parts.join('｜') };
}

export function flattenMistakes(cache = {}) {
    const result = [];
    for (const [quizKey, data] of Object.entries(cache)) {
        const walk = (value, path) => {
            if (!value || typeof value !== 'object') return;
            if (typeof value.question === 'string') {
                result.push({ ...value, quizKey, recordPath: path, id: `${quizKey}/${path}`, ...quizLabel(quizKey) });
                return;
            }
            for (const [key, child] of Object.entries(value)) walk(child, path ? `${path}/${key}` : key);
        };
        walk(data, '');
    }
    return result;
}

export { getArchivedBankKeys, isArchivedMistake };

export function lastReviewedAt(m, reviews = null) {
    if (!m) return null;
    const mistakeReviewed = Number(m.lastReviewed) || 0;
    const reviewAt = m.questionId ? Number(reviews?.[m.questionId]?.lastAt) || 0 : 0;
    const mistakeAt = Number(m.lastMistake) || 0;
    const latest = Math.max(mistakeReviewed, reviewAt, mistakeAt);
    return latest || null;
}

export function filterMistakes(items, { query = '', subject = '', subjects = null, quiz = '', status = 'active', sort = 'oldest', catalog = null, excludeArchived = false } = {}) {
    const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const rawSubjects = subjects ?? subject;
    const subjectList = (Array.isArray(rawSubjects) ? rawSubjects : [rawSubjects]).filter(Boolean);
    const subjectSet = subjectList.length ? new Set(subjectList) : null;
    const archived = excludeArchived ? (catalog instanceof Set ? catalog : getArchivedBankKeys(catalog)) : null;
    return items.filter(m => (!archived || !isArchivedMistake(m, archived))
        && (!subjectSet || subjectSet.has(m.subject)) && (!quiz || m.quizKey === quiz)
        && (status === 'answered'
            || (status === 'all' ? m.isMistake !== false
                : status === 'mastered' ? (m.isMistake !== false && m.status === 'mastered')
                : (m.isMistake !== false && m.status !== 'mastered')))
        && words.every(word => [m.question, m.title, m.subject, m.origin, ...Object.values(m.options || {})]
            .join(' ').toLocaleLowerCase().includes(word)))
        .sort((a, b) => {
            const difference = sort === 'frequent' ? ((b.count || 0) - (a.count || 0)) || ((b.attempts || 0) - (a.attempts || 0))
                : sort === 'oldest' ? (lastReviewedAt(a) || 0) - (lastReviewedAt(b) || 0)
                : (b.lastMistake || b.lastReviewed || 0) - (a.lastMistake || a.lastReviewed || 0);
            return difference || a.id.localeCompare(b.id, 'zh-Hant');
        });
}

export function canonicalQuestion(question) {
    const mapping = question.reverseLabelMapping || {};
    const mapAnswer = value => Array.isArray(value) ? value.map(v => mapping[v] || v) : mapping[value] || value;
    const rawOptions = question.options ? Object.fromEntries(Object.entries(question.options).map(([k, v]) => [mapping[k] || k, v])) : null;
    const options = rawOptions ? normalizeQuestionOptions(rawOptions) : null;
    const explanation = typeof question.explanation === 'string' ? question.explanation.replace(/[（(]\s*([A-L])\s*[）)]/g,
        (match, letter) => mapping[letter] ? `(${mapping[letter]})` : match) : '';
    return {
        questionId: question.questionId || null, revision: question.revision || 1, taxonomy: question.taxonomy || null,
        question: question.question, options, answer: question.options ? mapAnswer(question.answer) : question.answer,
        ...(isQuestionImage(question.image) ? { image: { path: question.image.path, alt: question.image.alt } } : {}),
        explanation, origin: question.origin || null,
        originalIndex: Number.isInteger(question.originalIndex) ? question.originalIndex : -1,
        isFillBlank: !options, isMultiSelect: !!options && Array.isArray(question.answer) && question.answer.length > 1,
        lastSelection: question.options ? mapAnswer(question.userSelection) || null : question.userSelection || null,
        reverseLabelMapping: null
    };
}

export function applyAttempt(previous, snapshot, { correct, eventId, now }) {
    if (previous?.recentEvents?.includes(eventId)) return previous;
    if (correct && !previous) return undefined;
    const streak = correct ? (previous?.correctStreak || 0) + 1 : 0;
    return {
        ...previous, ...snapshot, schemaVersion: 2,
        count: (Number(previous?.count) || 0) + (correct ? 0 : 1),
        firstMistake: previous?.firstMistake || previous?.lastMistake || now,
        lastMistake: correct ? (previous.lastMistake ?? previous.firstMistake ?? null) : now,
        lastReviewed: now, lastResult: correct ? 'correct' : 'wrong', correctStreak: streak,
        status: correct && (streak >= 2 || previous?.status === 'mastered') ? 'mastered' : 'active',
        recentEvents: [...(previous?.recentEvents || []).slice(-19), eventId]
    };
}

export function reconcileMistakeOnErrata(previous, snapshot, { sourcePath, eventId = null, becameCorrect = false } = {}) {
    if (!previous) return null;
    if (becameCorrect) {
        const hadEvent = Boolean(eventId && (previous.recentEvents?.includes(eventId) || previous.processedEvents?.[eventId]));
        const prevCount = Number(previous.count) || 0;
        const nextCount = hadEvent ? Math.max(0, prevCount - 1) : (prevCount <= 1 ? 0 : prevCount - 1);
        if (nextCount <= 0) return null;
        const recentEvents = eventId && Array.isArray(previous.recentEvents)
            ? previous.recentEvents.filter(id => id !== eventId)
            : previous.recentEvents;
        const processedEvents = previous.processedEvents ? { ...previous.processedEvents } : undefined;
        if (eventId && processedEvents) delete processedEvents[eventId];
        return {
            ...previous,
            ...snapshot,
            sourcePath,
            count: nextCount,
            lastResult: 'correct',
            ...(recentEvents ? { recentEvents } : {}),
            ...(processedEvents ? { processedEvents } : {})
        };
    }
    return {
        ...previous,
        ...snapshot,
        sourcePath,
        status: 'active',
        correctStreak: 0,
        lastResult: 'corrected'
    };
}

export function preparePractice(m, original) {
    const snapshot = canonicalQuestion(m);
    const q = original ? { ...snapshot, ...original } : snapshot;
    if (original && !isQuestionImage(original.image)) delete q.image;
    if (q.options) {
        if (Array.isArray(q.answer) && q.answer.length === 1) q.answer = q.answer[0];
        q.options = normalizeQuestionOptions(q.options);
    } else {
        delete q.options;
    }
    return { ...q, isFillBlank: !q.options, isMultiSelect: !!q.options && Array.isArray(q.answer) && q.answer.length > 1,
        isAnswered: false, isConfirmed: false, isCorrect: null, userSelection: null,
        reverseLabelMapping: null, mistakeQuizKey: m.quizKey, mistakeRecordPath: m.recordPath,
        sourcePath: m.sourcePath || m.quizKey };
}

export function collectUnitMistakes({ key = '', storageKey = '', mistakesCache = {}, progress = null, normalizeStorageKey = v => v } = {}) {
    const targetKey = storageKey || normalizeStorageKey(key);
    const result = [];
    const knownIds = new Set();
    const knownQuestions = new Set();

    for (const m of flattenMistakes(mistakesCache)) {
        const matchesUnit = (targetKey && (m.quizKey === targetKey || normalizeStorageKey(m.quizKey) === targetKey))
            || (m.sourcePath && targetKey && normalizeStorageKey(m.sourcePath) === targetKey);
        if (!matchesUnit) continue;
        if (m.questionId) knownIds.add(m.questionId);
        if (m.question) knownQuestions.add(m.question);
        if (m.status !== 'mastered') result.push(m);
    }

    const progressQuestions = Array.isArray(progress?.allQuestions) ? progress.allQuestions : [];
    for (const q of progressQuestions) {
        if (!q || !q.isAnswered || q.isCorrect || typeof q.question !== 'string') continue;
        if (q.questionId && knownIds.has(q.questionId)) continue;
        if (knownQuestions.has(q.question)) continue;
        if (q.questionId) knownIds.add(q.questionId);
        knownQuestions.add(q.question);
        result.push({
            ...canonicalQuestion(q),
            sourcePath: q.sourcePath || key,
            quizKey: targetKey,
            recordPath: q.mistakeRecordPath || q.questionId || null
        });
    }

    return result;
}

function latestReviewEvent(review) {
    if (!review?.events || typeof review.events !== 'object') return null;
    let latest = null;
    for (const event of Object.values(review.events)) {
        if (!event || typeof event !== 'object') continue;
        if (!latest || (Number(event.submittedAt) || 0) > (Number(latest.submittedAt) || 0)) latest = event;
    }
    return latest;
}

export function collectAnsweredQuestions({
    mistakes = [],
    progressCache = {},
    reviews = {},
    bankQuestions = {},
    normalizeStorageKey = v => String(v || '').replace(/\.json$/, ''),
    resolveSourceTitle = null,
    catalog = null,
    excludeArchived = true
} = {}) {
    const archived = excludeArchived ? (catalog instanceof Set ? catalog : getArchivedBankKeys(catalog)) : null;
    const items = [];
    const byQuestionId = new Map();
    const byKeyAndText = new Map();
    const missingSources = new Set();
    let unhydratedCount = 0;

    const register = item => {
        items.push(item);
        if (item.questionId) byQuestionId.set(item.questionId, item);
        const normKey = normalizeStorageKey(item.quizKey || item.sourcePath || '');
        if (normKey && item.question) byKeyAndText.set(`${normKey}\0${item.question}`, item);
        const normSource = normalizeStorageKey(item.sourcePath || '');
        if (normSource && normSource !== normKey && item.question) byKeyAndText.set(`${normSource}\0${item.question}`, item);
    };

    for (const m of mistakes) {
        if (!m || typeof m.question !== 'string') continue;
        if (archived && isArchivedMistake(m, archived)) continue;
        const review = m.questionId ? reviews?.[m.questionId] : null;
        const reviewed = lastReviewedAt(m, reviews);
        const attempts = Math.max(Number(review?.attempts) || 0, Number(m.count) || 1);
        const titleSource = resolveSourceTitle ? resolveSourceTitle(m.quizKey, m.sourcePath) : null;
        register({
            ...m,
            isMistake: true,
            lastReviewed: reviewed || m.lastReviewed,
            attempts,
            ...(titleSource ? quizLabel(titleSource) : {})
        });
    }

    const progressEntries = Object.entries(progressCache || {})
        .filter(([, p]) => p && typeof p === 'object' && Array.isArray(p.allQuestions))
        .sort(([, a], [, b]) => (Number(b.lastUpdated) || 0) - (Number(a.lastUpdated) || 0));

    for (const [progressKey, p] of progressEntries) {
        const updatedAt = Number(p.lastUpdated) || 0;
        for (let idx = 0; idx < p.allQuestions.length; idx++) {
            const q = p.allQuestions[idx];
            if (!q || !q.isAnswered || typeof q.question !== 'string' || !q.question.trim()) continue;
            const rawSource = q.sourcePath || p.selectedJson || (progressKey.startsWith('session_') ? '' : progressKey);
            if (!rawSource) continue;
            const quizKey = q.mistakeQuizKey || normalizeStorageKey(rawSource);
            if (archived && isArchivedMistake({ quizKey, sourcePath: rawSource, origin: q.origin }, archived)) continue;
            const snap = canonicalQuestion(q);
            const normIdx = snap.originalIndex >= 0 ? snap.originalIndex : idx;
            const qId = snap.questionId || normalizeQuestion(snap, rawSource, normIdx).questionId;
            const textKey = `${normalizeStorageKey(quizKey)}\0${snap.question}`;
            const existing = (qId && byQuestionId.get(qId)) || byKeyAndText.get(textKey);
            if (existing) {
                if (!existing.isMistake && updatedAt > (Number(existing.lastReviewed) || 0)) {
                    existing.lastReviewed = updatedAt;
                    if (snap.lastSelection != null) existing.lastSelection = snap.lastSelection;
                }
                continue;
            }
            const review = qId ? reviews?.[qId] : null;
            const latestEvent = latestReviewEvent(review);
            const lastReviewed = Math.max(Number(review?.lastAt) || 0, updatedAt) || null;
            const lastResult = review ? (review.lastCorrect ? 'correct' : 'wrong') : (q.isCorrect ? 'correct' : 'wrong');
            const titleSource = resolveSourceTitle ? resolveSourceTitle(quizKey, rawSource) : rawSource;
            register({
                ...snap,
                questionId: qId,
                sourcePath: rawSource,
                quizKey,
                recordPath: null,
                id: `answered/${quizKey}/${qId}`,
                ...quizLabel(titleSource),
                isMistake: false,
                status: 'answered',
                count: 0,
                attempts: Math.max(Number(review?.attempts) || 0, 1),
                lastMistake: null,
                lastReviewed,
                lastResult,
                correctStreak: Number(review?.streak) || (q.isCorrect ? 1 : 0),
                lastSelection: snap.lastSelection ?? latestEvent?.selectedAnswer ?? null
            });
        }
    }

    for (const [qId, review] of Object.entries(reviews || {})) {
        if (!review || typeof review !== 'object' || byQuestionId.has(qId)) continue;
        const rawSource = review.sourcePath || '';
        if (!rawSource) continue;
        const quizKey = normalizeStorageKey(rawSource);
        if (archived && isArchivedMistake({ quizKey, sourcePath: rawSource }, archived)) continue;
        const bankRows = bankQuestions[rawSource] || bankQuestions[quizKey] || null;
        if (!Array.isArray(bankRows)) {
            missingSources.add(rawSource);
            unhydratedCount++;
            continue;
        }
        const idx = bankRows.findIndex((row, i) => row && (row.questionId === qId || normalizeQuestion({ ...row, questionId: null }, rawSource, i).questionId === qId));
        if (idx < 0) continue;
        const snap = canonicalQuestion({ ...bankRows[idx], originalIndex: idx });
        const textKey = `${normalizeStorageKey(quizKey)}\0${snap.question}`;
        if (byKeyAndText.has(textKey)) continue;
        const latestEvent = latestReviewEvent(review);
        const titleSource = resolveSourceTitle ? resolveSourceTitle(quizKey, rawSource) : rawSource;
        register({
            ...snap,
            questionId: qId,
            sourcePath: rawSource,
            quizKey,
            recordPath: null,
            id: `answered/${quizKey}/${qId}`,
            ...quizLabel(titleSource),
            isMistake: false,
            status: 'answered',
            count: 0,
            attempts: Math.max(Number(review.attempts) || 0, 1),
            lastMistake: null,
            lastReviewed: Number(review.lastAt) || null,
            lastResult: review.lastCorrect ? 'correct' : 'wrong',
            correctStreak: Number(review.streak) || 0,
            lastSelection: latestEvent?.selectedAnswer ?? null
        });
    }

    return { items, missingSources: [...missingSources], unhydratedCount };
}
