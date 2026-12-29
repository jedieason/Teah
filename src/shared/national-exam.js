import { NATIONAL_EXAM_PREFIX, bankTitle, isNationalExamBank, stripBankPrefixes } from './banks.js';
import { canonicalQuestion } from '../features/mistakes/model.js';

export const NATIONAL_EXAM_UNITS = ['醫學一年份', '醫學一單元', '醫學二年份', '醫學二單元'];
export const NATIONAL_EXAM_UNIT_FOLDERS = new Set(['醫學一單元', '醫學二單元']);
export const NATIONAL_EXAM_YEAR_FOLDERS = new Set(['醫學一年份', '醫學二年份']);

const SUBJECT_ORDER = {
    '醫學一單元': ['解剖學', '胚胎學', '組織學', '生理學', '生物化學', '微生物學', '免疫學', '寄生蟲學', '公共衛生學'],
    '醫學二單元': ['病理學', '藥理學', '生理學', '生物化學', '微生物學', '免疫學', '寄生蟲學', '公共衛生學']
};

export function isNationalExamUnitFolder(folder) {
    return NATIONAL_EXAM_UNIT_FOLDERS.has(folder);
}

export function isNationalExamYearFolder(folder) {
    return NATIONAL_EXAM_YEAR_FOLDERS.has(folder);
}

export function nationalExamUnitOrder(name) {
    const index = NATIONAL_EXAM_UNITS.indexOf(name);
    return index >= 0 ? index : NATIONAL_EXAM_UNITS.length;
}

export function parseExamSession(session = '') {
    const text = String(session || '').trim();
    const match = text.match(/^0*(\d{2,3})\s*年\s*第([一二12])次/);
    if (!match) {
        return {
            raw: text,
            year: '',
            yearNumber: -1,
            yearLabel: text,
            term: 0,
            termLabel: ''
        };
    }
    const yearNumber = Number(match[1]);
    const year = String(yearNumber).padStart(3, '0');
    const term = match[2] === '二' || match[2] === '2' ? 2 : 1;
    const termLabel = term === 2 ? '第二次' : '第一次';
    return {
        raw: text,
        year,
        yearNumber,
        yearLabel: `${yearNumber} 年`,
        term,
        termLabel
    };
}

export function parseNationalExamBank(key, catalog = null) {
    const entry = catalog?.[key];
    const clean = stripBankPrefixes(bankTitle(key, catalog));
    const parts = clean.split('｜').filter(Boolean);
    const unit = entry?.unit || parts[0] || '其他';
    let subUnit = entry?.subUnit || '';
    let examSession = entry?.examSession || '';
    if (!subUnit && !examSession) {
        if (parts.length >= 3) {
            subUnit = parts[1];
            examSession = parts.slice(2).join('｜');
        } else if (parts.length === 2) {
            examSession = parts[1];
        }
    } else if (!examSession) {
        examSession = parts.length >= 3 ? parts.slice(2).join('｜') : (parts[1] || '');
    }
    const parsedSession = parseExamSession(examSession);
    return {
        key,
        unit,
        subUnit,
        examSession,
        ...parsedSession
    };
}

export function nationalExamAllStorageKey(unit, subUnit) {
    return `${NATIONAL_EXAM_PREFIX}${unit}｜${subUnit}｜__ALL__`;
}

export function nationalExamYearStorageKey(unit, subUnit, year) {
    const normalized = /^\d+$/.test(String(year)) ? String(Number(year)).padStart(3, '0') : String(year);
    return `${NATIONAL_EXAM_PREFIX}${unit}｜${subUnit}｜__YEAR_${normalized}__`;
}

export function parseCompositeNationalExamKey(storageKey = '') {
    const clean = stripBankPrefixes(storageKey);
    const parts = clean.split('｜');
    if (parts.length < 3) return null;
    const [unit, subUnit, suffix] = parts;
    if (suffix === '__ALL__') {
        return {
            kind: 'all',
            unit,
            subUnit,
            year: null,
            yearNumber: null,
            storageKey,
            title: `${unit}｜${subUnit}（全）`,
            shortTitle: `${subUnit}（全）`
        };
    }
    const yearMatch = suffix.match(/^__YEAR_(\d{2,3})__$/);
    if (yearMatch) {
        const yearNumber = Number(yearMatch[1]);
        const year = String(yearNumber).padStart(3, '0');
        return {
            kind: 'year',
            unit,
            subUnit,
            year,
            yearNumber,
            storageKey,
            title: `${unit}｜${subUnit} · ${yearNumber} 年`,
            shortTitle: `${subUnit} · ${yearNumber} 年`
        };
    }
    return null;
}

export function isNationalExamProgress(progressKey, progress = null, catalog = null) {
    if (progress?.examScope === 'national-exam') return true;
    if (progress?.examScope === 'library') return false;
    if (progress?.selectedJson && isNationalExamBank(progress.selectedJson, catalog)) return true;
    if (progressKey && isNationalExamBank(progressKey, catalog)) return true;
    if (progressKey && parseCompositeNationalExamKey(progressKey)) return true;
    return false;
}

export function formatNationalExamTitle(key, catalog = null) {
    const composite = parseCompositeNationalExamKey(key);
    if (composite) return composite.title;
    const clean = stripBankPrefixes(bankTitle(key, catalog)).replace(/\.json$/, '');
    const parts = clean.split('｜');
    if (parts.length >= 3) {
        return `${parts[0]}｜${parts[1]} · ${parts.slice(2).join('｜')}`;
    }
    return clean;
}

export function isNationalExamSearchIndexedBank(key, catalog = null) {
    if (!isNationalExamBank(key, catalog)) return false;
    const entry = catalog?.[key];
    if (entry?.unit && NATIONAL_EXAM_UNIT_FOLDERS.has(entry.unit)) return false;
    const parsed = parseNationalExamBank(key, catalog);
    if (NATIONAL_EXAM_UNIT_FOLDERS.has(parsed.unit)) return false;
    return true;
}

function questionProgressUid(q, fallbackIndex = -1) {
    if (q?.questionId) return `id:${q.questionId}`;
    if (Number.isInteger(q?.originalIndex) && q.originalIndex >= 0) return `idx:${q.originalIndex}`;
    if (typeof q?.question === 'string' && q.question.trim()) return `q:${q.question.trim()}`;
    return fallbackIndex >= 0 ? `pos:${fallbackIndex}` : '';
}

function resolveQuestionBankKey(q, progress, progressKey, bankKeySet, storageKeyToBankKey) {
    const candidates = [q?.sourcePath, progress?.selectedJson, progressKey].filter(Boolean);
    for (const candidate of candidates) {
        if (bankKeySet.has(candidate)) return candidate;
        const mapped = storageKeyToBankKey.get(candidate);
        if (mapped) return mapped;
    }
    return null;
}

/**
 * Computes deduplicated answered question records per underlying session bankKey,
 * syncing progress across individual sessions, per-year composite quizzes, and "全" quizzes.
 */
export function collectSyncedAnsweredMap({ unit, subUnit, bankKeys, catalog = {}, progressCache = {}, getStorageKey = key => key }) {
    const bankKeySet = new Set(bankKeys);
    const storageKeyToBankKey = new Map();
    const answeredByBank = new Map();

    for (const key of bankKeys) {
        answeredByBank.set(key, new Map());
        storageKeyToBankKey.set(key, key);
        const sKey = catalog[key]?.storageKey || getStorageKey(key);
        if (sKey) storageKeyToBankKey.set(sKey, key);
    }

    const relevantProgressKeys = new Set();
    for (const key of bankKeys) {
        relevantProgressKeys.add(catalog[key]?.storageKey || getStorageKey(key));
        relevantProgressKeys.add(key);
    }
    if (unit && subUnit) {
        relevantProgressKeys.add(nationalExamAllStorageKey(unit, subUnit));
        const years = new Set(bankKeys.map(k => parseNationalExamBank(k, catalog).year).filter(Boolean));
        for (const year of years) {
            relevantProgressKeys.add(nationalExamYearStorageKey(unit, subUnit, year));
        }
    }

    const recordFromProgress = (progressKey, progress) => {
        if (!progress || !Array.isArray(progress.allQuestions)) return;
        const updatedAt = Number(progress.lastUpdated) || 0;
        for (let i = 0; i < progress.allQuestions.length; i++) {
            const q = progress.allQuestions[i];
            if (!q || !q.isAnswered) continue;
            const bankKey = resolveQuestionBankKey(q, progress, progressKey, bankKeySet, storageKeyToBankKey);
            if (!bankKey) continue;
            const uid = questionProgressUid(q, i);
            if (!uid) continue;
            const map = answeredByBank.get(bankKey);
            const existing = map.get(uid);
            if (!existing || updatedAt >= existing.updatedAt) {
                map.set(uid, { question: q, updatedAt, sourceProgressKey: progressKey });
            }
        }
    };

    for (const pKey of relevantProgressKeys) {
        if (progressCache[pKey]) {
            recordFromProgress(pKey, progressCache[pKey]);
        }
    }

    return answeredByBank;
}

export function computeBanksSyncedProgress({ unit, subUnit, bankKeys, catalog = {}, progressCache = {}, getStorageKey = key => key, answeredByBank = null }) {
    const map = answeredByBank || collectSyncedAnsweredMap({ unit, subUnit, bankKeys, catalog, progressCache, getStorageKey });
    let total = 0;
    let done = 0;
    for (const key of bankKeys) {
        const direct = progressCache[catalog[key]?.storageKey || getStorageKey(key)];
        const bankTotal = catalog[key]?.count || direct?.allQuestions?.length || 0;
        const bankDone = Math.min(bankTotal, map.get(key)?.size || 0);
        total += bankTotal;
        done += bankDone;
    }
    return {
        done,
        total,
        percent: total ? Math.min(100, Math.round((done / total) * 100)) : 0
    };
}

export function groupNationalExamSubUnits(unit, bankKeys, catalog = {}) {
    const bySubUnit = new Map();
    for (const key of bankKeys) {
        const parsed = parseNationalExamBank(key, catalog);
        const subUnit = parsed.subUnit || '其他';
        if (!bySubUnit.has(subUnit)) bySubUnit.set(subUnit, []);
        bySubUnit.get(subUnit).push({ ...parsed, count: catalog[key]?.count || 0 });
    }

    const order = SUBJECT_ORDER[unit] || [];
    const sortedSubUnits = [...bySubUnit.entries()].sort(([a], [b]) => {
        const idxA = order.indexOf(a);
        const idxB = order.indexOf(b);
        if (idxA >= 0 && idxB >= 0) return idxA - idxB;
        if (idxA >= 0) return -1;
        if (idxB >= 0) return 1;
        return a.localeCompare(b, 'zh-Hant');
    });

    return sortedSubUnits.map(([subUnit, entries]) => {
        const byYear = new Map();
        for (const item of entries) {
            const yearKey = item.year || item.examSession || item.key;
            if (!byYear.has(yearKey)) {
                byYear.set(yearKey, {
                    year: item.year,
                    yearNumber: item.yearNumber,
                    yearLabel: item.yearLabel || yearKey,
                    sessions: [],
                    bankKeys: [],
                    totalQuestions: 0
                });
            }
            const group = byYear.get(yearKey);
            group.sessions.push(item);
            group.bankKeys.push(item.key);
            group.totalQuestions += item.count;
        }

        const years = [...byYear.values()]
            .map(group => {
                group.sessions.sort((a, b) => a.term - b.term || a.examSession.localeCompare(b.examSession, 'zh-Hant', { numeric: true }));
                group.bankKeys = group.sessions.map(s => s.key);
                group.storageKey = group.sessions.length === 1
                    ? (catalog[group.sessions[0].key]?.storageKey || group.sessions[0].key)
                    : nationalExamYearStorageKey(unit, subUnit, group.year);
                return group;
            })
            .sort((a, b) => b.yearNumber - a.yearNumber || b.yearLabel.localeCompare(a.yearLabel, 'zh-Hant', { numeric: true }));

        const allBankKeys = years.flatMap(y => y.bankKeys);
        const totalQuestions = years.reduce((sum, y) => sum + y.totalQuestions, 0);

        return {
            unit,
            subUnit,
            allStorageKey: nationalExamAllStorageKey(unit, subUnit),
            bankKeys: allBankKeys,
            years,
            totalQuestions,
            sessionCount: allBankKeys.length
        };
    });
}

export function buildSyncedResumeState(bankKeys, questionsByBank, answeredByBank) {
    const allQuestions = [];
    let firstUnansweredIndex = -1;

    for (const bankKey of bankKeys) {
        const rows = questionsByBank.get(bankKey) || [];
        const answeredMap = answeredByBank?.get(bankKey) || new Map();

        rows.forEach((raw, idx) => {
            const q = JSON.parse(JSON.stringify(raw));
            q.sourcePath = q.sourcePath || bankKey;
            q.originalIndex = q.originalIndex ?? idx;
            if (Array.isArray(q.answer) && q.answer.length === 1) q.answer = q.answer[0];
            if (!q.options) {
                q.isFillBlank = true;
                q.isMultiSelect = false;
            } else {
                q.isFillBlank = false;
                q.isMultiSelect = Array.isArray(q.answer) && q.answer.length > 1;
            }

            const uid = questionProgressUid(q, idx);
            const record = answeredMap.get(uid);
            if (record?.question) {
                const canonical = canonicalQuestion(record.question);
                q.isAnswered = true;
                q.isConfirmed = true;
                q.isCorrect = Boolean(record.question.isCorrect);
                q.userSelection = canonical.lastSelection;
                q.reverseLabelMapping = null;
            } else {
                q.isAnswered = false;
                q.isConfirmed = false;
                q.isCorrect = null;
                q.userSelection = null;
                if (firstUnansweredIndex < 0) firstUnansweredIndex = allQuestions.length;
            }
            allQuestions.push(q);
        });
    }

    return {
        allQuestions,
        currentIndex: firstUnansweredIndex >= 0 ? firstUnansweredIndex : allQuestions.length
    };
}
