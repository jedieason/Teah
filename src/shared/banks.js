export const ARCHIVE_PREFIX = '_Archive_';
export const NATIONAL_EXAM_PREFIX = '_NationalExam_';

export const reservedBankKeys = new Set([
    'progress', 'mistakes', 'mistake', 'API_KEY', 'quizCatalog', 'quizAliases', 'config', 'learning',
    'contentDrafts', 'auditLog', 'feedback', 'flashcard', 'questionImages', '__empty', '__proto__', 'constructor', 'prototype'
]);

export function validBankName(name) {
    return typeof name === 'string' && !!name.trim() && !/[.#$\[\]/\x00-\x1f\x7f]/u.test(name)
        && !reservedBankKeys.has(name) && new TextEncoder().encode(name).length <= 768;
}

export function stripBankPrefixes(key = '') {
    return String(key || '').replace(/^_Archive_/, '').replace(/^_NationalExam_/, '');
}

export function isNationalExamBank(key, catalog = null) {
    if (!key || typeof key !== 'string') return false;
    const withoutArchive = key.replace(/^_Archive_/, '');
    if (withoutArchive.startsWith(NATIONAL_EXAM_PREFIX)) return true;
    return catalog?.[key]?.section === 'national-exam';
}

export function bankTitle(key, catalog) {
    const title = catalog?.[key]?.title;
    return typeof title === 'string' && title.trim() ? title : key || '';
}

export function getArchivedBankKeys(catalog = {}) {
    const archived = new Set();
    if (!catalog) return archived;
    const entries = Array.isArray(catalog) ? catalog.map(k => [k, {}])
        : catalog instanceof Set ? [...catalog].map(k => [k, {}])
        : Object.entries(catalog);

    const activeKeys = new Set();
    for (const [key, value] of entries) {
        if (typeof key !== 'string') continue;
        if (!key.startsWith('_Archive_')) {
            activeKeys.add(key);
            const clean = key.replace(/\.json$/, '');
            activeKeys.add(clean);
            activeKeys.add(clean.replace(/[.$#[\]/]/g, '_'));
            if (value?.storageKey) {
                activeKeys.add(value.storageKey);
                activeKeys.add(value.storageKey.replace(/[.$#[\]/]/g, '_'));
            }
        }
    }

    for (const [key, value] of entries) {
        if (typeof key !== 'string') continue;
        if (key.startsWith('_Archive_')) {
            archived.add(key);
            const clean = key.replace(/^_Archive_/, '').replace(/\.json$/, '');
            if (!activeKeys.has(clean)) {
                archived.add(clean);
                archived.add(clean.replace(/[.$#[\]/]/g, '_'));
            }
            if (value?.storageKey && !activeKeys.has(value.storageKey)) {
                archived.add(value.storageKey);
                archived.add(value.storageKey.replace(/[.$#[\]/]/g, '_'));
            }
        }
    }
    return archived;
}

export function isArchivedSource(m, catalog = null) {
    if (!m) return false;
    const quizKey = typeof m === 'string' ? m : m.quizKey || '';
    const sourcePath = typeof m === 'object' ? m.sourcePath || '' : '';
    const origin = typeof m === 'object' ? m.origin || '' : '';
    if (quizKey.startsWith('_Archive_') || sourcePath.startsWith('_Archive_') || origin.startsWith('_Archive_')) return true;
    if (catalog) {
        const archived = catalog instanceof Set ? catalog : getArchivedBankKeys(catalog);
        if (quizKey && archived.has(quizKey)) return true;
        if (sourcePath && archived.has(sourcePath)) return true;
        const cleanQuizKey = quizKey.replace(/^_Archive_/, '').replace(/\.json$/, '');
        if (cleanQuizKey && archived.has(cleanQuizKey)) return true;
        const cleanSource = sourcePath.replace(/^_Archive_/, '').replace(/\.json$/, '');
        if (cleanSource && archived.has(cleanSource)) return true;
    }
    return false;
}
