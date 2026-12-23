import test from 'node:test';
import assert from 'node:assert/strict';
import { flattenMistakes, filterMistakes, canonicalQuestion, applyAttempt, reconcileMistakeOnErrata, preparePractice, collectUnitMistakes, collectAnsweredQuestions, getArchivedBankKeys, isArchivedMistake, lastReviewedAt } from '../src/features/mistakes/model.js';
import { validateQuiz } from '../src/shared/content.js';

test('legacy nested paths remain addressable without changing Firebase keys', () => {
    const rows = flattenMistakes({ '藥理｜B10': { abc: { def: { question: 'Q', count: 3 } } } });
    assert.equal(rows[0].recordPath, 'abc/def');
    assert.equal(rows[0].subject, '藥理');
    assert.equal(rows[0].title, 'B10');
});
test('two consecutive correct attempts master a question; later error reopens it', () => {
    const snapshot = { question: 'Q', answer: 'A' };
    let m = applyAttempt(null, snapshot, { correct: false, now: 1, eventId: '1' });
    m = applyAttempt(m, snapshot, { correct: true, now: 2, eventId: '2' });
    assert.equal(m.status, 'active');
    m = applyAttempt(m, snapshot, { correct: true, now: 3, eventId: '3' });
    assert.equal(m.status, 'mastered'); assert.equal(m.count, 1);
    m = applyAttempt(m, snapshot, { correct: false, now: 4, eventId: '4' });
    assert.equal(m.status, 'active'); assert.equal(m.correctStreak, 0); assert.equal(m.count, 2);
    assert.equal(m.firstMistake, 1);
});
test('retried events cannot double-count mistakes', () => {
    const event = { correct: false, now: 10, eventId: 'same-event' };
    const m = applyAttempt(null, { question: 'Q' }, event);
    assert.deepEqual(applyAttempt(m, { question: 'Q' }, event), m);
});
test('shuffle mapping restores original options, multiple answers, selection and explanation', () => {
    const q = canonicalQuestion({ question: 'Q', options: { A: 'second', B: 'first', C: 'third' },
        answer: ['A', 'C'], userSelection: ['B'], reverseLabelMapping: { A: 'B', B: 'A', C: 'C' }, explanation: '(A) yes (B) no' });
    assert.deepEqual(q.options, { B: 'second', A: 'first', C: 'third' });
    assert.deepEqual(q.answer, ['B', 'C']); assert.deepEqual(q.lastSelection, ['A']);
    assert.equal(q.explanation, '(B) yes (A) no');
});
test('fill-in and single element legacy arrays are normalized for practice', () => {
    const single = preparePractice({ question: 'Q', options: { A: '1', B: '2' }, answer: ['A'], quizKey: 'unit', recordPath: 'key' });
    assert.equal(single.answer, 'A'); assert.equal(single.isMultiSelect, false);
    const fill = preparePractice({ question: 'Q', answer: ['BCR', 'ABL'], quizKey: 'unit', recordPath: 'key' });
    assert.equal(fill.isFillBlank, true); assert.deepEqual(fill.answer, ['BCR', 'ABL']);
    assert.equal(fill.sourcePath, 'unit'); assert.equal(fill.mistakeRecordPath, 'key');
});
test('filters combine words, bank, subject and status without mutating the input', () => {
    const rows = flattenMistakes({ '檢驗｜B10': { a: { question: 'PCR Ct value', count: 2, lastMistake: 10 }, b: { question: 'PCR', status: 'mastered', count: 4, lastMistake: 20 } }, '藥理｜B09': { c: { question: 'PCR', count: 1 } } });
    assert.equal(filterMistakes(rows, { query: 'PCR Ct', subject: '檢驗' }).length, 1);
    assert.equal(filterMistakes(rows, { status: 'mastered' })[0].recordPath, 'b');
    assert.equal(filterMistakes(rows, { status: 'all', sort: 'frequent' })[0].recordPath, 'b');
    assert.equal(rows[0].recordPath, 'a');
});
test('filterMistakes supports multiple subjects simultaneously', () => {
    const rows = flattenMistakes({
        '生理｜A01': { a: { question: 'Physiology Q1' } },
        '病理｜B01': { b: { question: 'Pathology Q1' } },
        '藥理｜C01': { c: { question: 'Pharmacology Q1' } }
    });
    const multi = filterMistakes(rows, { subject: ['生理', '藥理'] });
    assert.equal(multi.length, 2);
    assert.ok(multi.some(m => m.subject === '生理'));
    assert.ok(multi.some(m => m.subject === '藥理'));
    assert.ok(!multi.some(m => m.subject === '病理'));

    const all = filterMistakes(rows, { subject: [] });
    assert.equal(all.length, 3);

    const named = filterMistakes(rows, { subjects: ['病理'] });
    assert.equal(named.length, 1);
    assert.equal(named[0].subject, '病理');
});
test('malformed banks are rejected before upload', () => {
    assert.throws(() => validateQuiz([]));
    assert.throws(() => validateQuiz([{ question: 'Q', options: { A: '1', B: '2' }, answer: 'C' }]));
    assert.throws(() => validateQuiz([{ question: 'Q', answer: [] }]));
    assert.equal(validateQuiz([{ question: 'Q', answer: ['BCR'] }]).length, 1);
});

test('getArchivedBankKeys and isArchivedMistake detect archived bank mistakes accurately', () => {
    const catalog = {
        '_Archive_生理學實驗｜B09': { count: 28, storageKey: '生理學實驗｜B09' },
        '_Archive_神經解剖學｜B08 期末.json': { count: 10, storageKey: '神經解剖學｜B08 期末' },
        '檢驗醫學區段一｜B04 考古': { count: 50, storageKey: '檢驗醫學區段一｜B04 考古' }
    };
    const archivedKeys = getArchivedBankKeys(catalog);
    assert.ok(archivedKeys.has('_Archive_生理學實驗｜B09'));
    assert.ok(archivedKeys.has('生理學實驗｜B09'));
    assert.ok(archivedKeys.has('神經解剖學｜B08 期末'));
    assert.ok(!archivedKeys.has('檢驗醫學區段一｜B04 考古'));

    // Directly prefixed mistakes
    assert.ok(isArchivedMistake({ quizKey: '_Archive_隨意科目｜T01' }));
    assert.ok(isArchivedMistake({ quizKey: '隨意科目｜T01', sourcePath: '_Archive_隨意科目｜T01.json' }));
    assert.ok(isArchivedMistake({ quizKey: '隨意科目｜T01', origin: '_Archive_隨意科目｜T01' }));

    // Storage key in catalog
    assert.ok(isArchivedMistake({ quizKey: '生理學實驗｜B09' }, catalog));
    assert.ok(isArchivedMistake({ quizKey: '神經解剖學｜B08 期末' }, catalog));

    // Active bank in catalog
    assert.ok(!isArchivedMistake({ quizKey: '檢驗醫學區段一｜B04 考古' }, catalog));
});

test('filterMistakes excludes archived bank questions when excludeArchived is true', () => {
    const catalog = {
        '_Archive_生理學實驗｜B09': { count: 28, storageKey: '生理學實驗｜B09' },
        '檢驗醫學區段一｜B04 考古': { count: 50, storageKey: '檢驗醫學區段一｜B04 考古' }
    };
    const rows = flattenMistakes({
        '生理學實驗｜B09': { a: { question: 'Archived mistake Q1' } },
        '_Archive_神經解剖學｜B08': { b: { question: 'Direct archived Q2' } },
        '檢驗醫學區段一｜B04 考古': { c: { question: 'Active mistake Q3' } }
    });

    const filtered = filterMistakes(rows, { catalog, excludeArchived: true });
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].question, 'Active mistake Q3');
    assert.equal(filtered[0].quizKey, '檢驗醫學區段一｜B04 考古');
});

test('filterMistakes combines active status, query, subjects, and excludeArchived correctly', () => {
    const catalog = {
        '_Archive_生理學實驗｜B09': { count: 28, storageKey: '生理學實驗｜B09' },
        '_Archive_神經解剖學｜B08': { count: 15, storageKey: '神經解剖學｜B08' },
        '檢驗醫學區段一｜B04 考古': { count: 50, storageKey: '檢驗醫學區段一｜B04 考古' },
        '藥理區段一｜B10 考古': { count: 40, storageKey: '藥理區段一｜B10 考古' }
    };
    const rows = flattenMistakes({
        '生理學實驗｜B09': {
            a: { question: 'Archived mistake Q1 (active status)', status: 'active', count: 1, lastMistake: 10 }
        },
        '_Archive_神經解剖學｜B08': {
            b: { question: 'Direct archived Q2 (mastered)', status: 'mastered', count: 2, lastMistake: 20 }
        },
        '檢驗醫學區段一｜B04 考古': {
            c: { question: 'Active mistake Q3 (PCR test)', status: 'active', count: 3, lastMistake: 30 }
        },
        '藥理區段一｜B10 考古': {
            d: { question: 'Active mistake Q4 (PCR drug)', status: 'mastered', count: 4, lastMistake: 40 }
        }
    });

    // Default excludeArchived: false includes all rows
    assert.equal(filterMistakes(rows, { status: 'all' }).length, 4);

    // excludeArchived: true filters out both archived items
    const nonArchivedAll = filterMistakes(rows, { catalog, excludeArchived: true, status: 'all' });
    assert.equal(nonArchivedAll.length, 2);
    assert.deepEqual(nonArchivedAll.map(m => m.quizKey).sort(), ['檢驗醫學區段一｜B04 考古', '藥理區段一｜B10 考古']);

    // Combine excludeArchived with status: 'active'
    const nonArchivedActive = filterMistakes(rows, { catalog, excludeArchived: true, status: 'active' });
    assert.equal(nonArchivedActive.length, 1);
    assert.equal(nonArchivedActive[0].question, 'Active mistake Q3 (PCR test)');

    // Combine excludeArchived with query
    const queried = filterMistakes(rows, { catalog, excludeArchived: true, status: 'all', query: 'PCR' });
    assert.equal(queried.length, 2);

    // Combine excludeArchived with subject
    const subjectFiltered = filterMistakes(rows, { catalog, excludeArchived: true, status: 'all', subject: '藥理區段一' });
    assert.equal(subjectFiltered.length, 1);
    assert.equal(subjectFiltered[0].quizKey, '藥理區段一｜B10 考古');
});

test('getArchivedBankKeys prioritizes active catalog bank if name collision occurs', () => {
    // If an active bank exists with name X, X should not be treated as archived even if an old archive existed
    const catalog = {
        '_Archive_微生物｜期中考': { count: 20, storageKey: '微生物｜期中考' },
        '微生物｜期中考': { count: 25, storageKey: '微生物｜期中考' }
    };
    const archivedKeys = getArchivedBankKeys(catalog);
    assert.ok(archivedKeys.has('_Archive_微生物｜期中考'));
    assert.ok(!archivedKeys.has('微生物｜期中考'));

    assert.ok(isArchivedMistake({ quizKey: '_Archive_微生物｜期中考' }, catalog));
    assert.ok(!isArchivedMistake({ quizKey: '微生物｜期中考' }, catalog));
});

test('reconcileMistakeOnErrata removes a single false mistake when errata makes the attempt correct', () => {
    const m = applyAttempt(null, { question: 'Q', answer: 'D' }, { correct: false, now: 100, eventId: 's1_q1' });
    const removed = reconcileMistakeOnErrata(m, { question: 'Q', answer: 'C' }, { sourcePath: 'unit', eventId: 's1_q1', becameCorrect: true });
    assert.equal(removed, null);
});

test('reconcileMistakeOnErrata decrements count and preserves prior mistakes when errata reverses latest wrong attempt', () => {
    let m = applyAttempt(null, { question: 'Q', answer: 'D' }, { correct: false, now: 100, eventId: 's0_q1' });
    m = applyAttempt(m, { question: 'Q', answer: 'D' }, { correct: false, now: 200, eventId: 's1_q1' });
    const updated = reconcileMistakeOnErrata(m, { question: 'Q', answer: 'C' }, { sourcePath: 'unit', eventId: 's1_q1', becameCorrect: true });
    assert.equal(updated.count, 1);
    assert.equal(updated.answer, 'C');
    assert.equal(updated.lastResult, 'correct');
    assert.deepEqual(updated.recentEvents, ['s0_q1']);
});

test('reconcileMistakeOnErrata updates snapshot without adding count when errata does not make attempt correct', () => {
    const m = { question: 'Q', answer: 'B', count: 3, status: 'mastered', correctStreak: 2 };
    const updated = reconcileMistakeOnErrata(m, { question: 'Q', answer: 'A' }, { sourcePath: 'unit', eventId: 's1_q1', becameCorrect: false });
    assert.equal(updated.count, 3);
    assert.equal(updated.answer, 'A');
    assert.equal(updated.status, 'active');
    assert.equal(updated.lastResult, 'corrected');
});

test('collectUnitMistakes gathers active unit mistakes, excludes mastered and other units, and falls back to progress wrong answers', () => {
    const normalizeStorageKey = p => String(p || '').replace(/\.json$/, '');
    const mistakesCache = {
        '病理區段五單元｜肝臟': {
            q1: { questionId: 'q1', question: 'Liver Q1', status: 'active', originalIndex: 0, sourcePath: '病理區段五單元｜肝臟.json' },
            q2: { questionId: 'q2', question: 'Liver Q2', status: 'mastered', originalIndex: 1, sourcePath: '病理區段五單元｜肝臟.json' }
        },
        '病理區段五單元｜胰臟': {
            p1: { questionId: 'p1', question: 'Pancreas Q1', status: 'active', originalIndex: 0 }
        }
    };
    const progress = {
        allQuestions: [
            { questionId: 'q1', question: 'Liver Q1', isAnswered: true, isCorrect: false, options: { A: '1', B: '2' }, answer: 'A', originalIndex: 0 },
            { questionId: 'q2', question: 'Liver Q2', isAnswered: true, isCorrect: false, options: { A: '1', B: '2' }, answer: 'B', originalIndex: 1 },
            { questionId: 'q3', question: 'Liver Q3 (progress only)', isAnswered: true, isCorrect: false, options: { A: '1', B: '2' }, answer: 'A', originalIndex: 2 },
            { questionId: 'q4', question: 'Liver Q4 (correct)', isAnswered: true, isCorrect: true, options: { A: '1', B: '2' }, answer: 'A', originalIndex: 3 },
            { questionId: 'q5', question: 'Liver Q5 (unanswered)', isAnswered: false, isCorrect: null, options: { A: '1', B: '2' }, answer: 'A', originalIndex: 4 }
        ]
    };

    const items = collectUnitMistakes({
        key: '病理區段五單元｜肝臟.json',
        storageKey: '病理區段五單元｜肝臟',
        mistakesCache,
        progress,
        normalizeStorageKey
    });

    assert.equal(items.length, 2);
    assert.deepEqual(items.map(m => m.questionId), ['q1', 'q3']);
    assert.equal(items[1].quizKey, '病理區段五單元｜肝臟');
    assert.equal(items[1].sourcePath, '病理區段五單元｜肝臟.json');
});

test('lastReviewedAt prefers latest mistake review or learning review over initial mistake timestamp', () => {
    const initial = { questionId: 'q1', lastMistake: 100 };
    assert.equal(lastReviewedAt(initial), 100);
    assert.equal(lastReviewedAt({ ...initial, lastReviewed: 250 }), 250);
    assert.equal(lastReviewedAt({ ...initial, lastReviewed: 100 }, { q1: { lastAt: 300 } }), 300);
    assert.equal(lastReviewedAt({ ...initial, lastReviewed: 400 }, { q1: { lastAt: 300 } }), 400);
    assert.equal(lastReviewedAt({}), null);
});

test('applyAttempt updates lastReviewed on correct review without clobbering lastMistake or writing undefined', () => {
    const snapshot = { question: 'Q', answer: 'A' };
    const first = applyAttempt(null, snapshot, { correct: false, now: 100, eventId: 'e1' });
    assert.equal(first.lastMistake, 100);
    assert.equal(first.lastReviewed, 100);

    const reviewed = applyAttempt(first, snapshot, { correct: true, now: 500, eventId: 'e2' });
    assert.equal(reviewed.lastMistake, 100);
    assert.equal(reviewed.lastReviewed, 500);
    assert.equal(reviewed.correctStreak, 1);

    const legacyReviewed = applyAttempt({ question: 'Legacy', count: 1 }, snapshot, { correct: true, now: 600, eventId: 'e3' });
    assert.equal(legacyReviewed.lastMistake, null);
    assert.equal(legacyReviewed.lastReviewed, 600);
    assert.equal(Object.values(legacyReviewed).includes(undefined), false);
});

test('oldest sort is the default and orders mistakes by lastReviewed after practice rather than original mistake time', () => {
    const rows = flattenMistakes({
        '臨醫｜肝臟': {
            q1: { question: 'Q1', lastMistake: 100, lastReviewed: 500 },
            q2: { question: 'Q2', lastMistake: 200 }
        }
    });
    assert.deepEqual(filterMistakes(rows).map(m => m.recordPath), ['q2', 'q1']);
    const ordered = filterMistakes(rows, { sort: 'oldest' });
    assert.deepEqual(ordered.map(m => m.recordPath), ['q2', 'q1']);
});

test('collectAnsweredQuestions combines mistakes, progress answers, and hydrated review records without duplicates', () => {
    const mistakes = flattenMistakes({
        '臨醫｜肝臟': {
            q1: { questionId: 'q1', question: 'Liver Q1', options: { A: '1', B: '2' }, answer: 'A', count: 2, status: 'active', lastMistake: 100, lastReviewed: 200 }
        }
    });
    const progressCache = {
        '臨醫｜肝臟': {
            selectedJson: '臨醫｜肝臟',
            lastUpdated: 300,
            allQuestions: [
                { questionId: 'q1', question: 'Liver Q1', options: { A: '1', B: '2' }, answer: 'A', originalIndex: 0, isAnswered: true, isCorrect: true, userSelection: 'A' },
                { questionId: 'q2', question: 'Liver Q2 (correct only)', options: { A: '1', B: '2' }, answer: 'B', originalIndex: 1, isAnswered: true, isCorrect: true, userSelection: 'B' },
                { questionId: 'q3', question: 'Liver Q3 (unanswered)', options: { A: '1', B: '2' }, answer: 'A', originalIndex: 2, isAnswered: false, isCorrect: null }
            ]
        },
        '_Archive_舊科｜舊卷': {
            selectedJson: '_Archive_舊科｜舊卷',
            lastUpdated: 400,
            allQuestions: [
                { questionId: 'arch1', question: 'Archived Q', options: { A: '1', B: '2' }, answer: 'A', originalIndex: 0, isAnswered: true, isCorrect: true }
            ]
        }
    };
    const reviews = {
        q1: { lastAt: 250, lastCorrect: true, attempts: 3, streak: 1, sourcePath: '臨醫｜肝臟' },
        q2: { lastAt: 350, lastCorrect: true, attempts: 2, streak: 2, sourcePath: '臨醫｜肝臟' },
        q4: { lastAt: 450, lastCorrect: true, attempts: 1, streak: 1, sourcePath: '藥理｜抗生素', events: { e4: { submittedAt: 450, selectedAnswer: 'B' } } }
    };

    const beforeHydration = collectAnsweredQuestions({ mistakes, progressCache, reviews });
    assert.deepEqual(beforeHydration.items.map(m => m.questionId), ['q1', 'q2']);
    assert.deepEqual(beforeHydration.missingSources, ['藥理｜抗生素']);
    assert.equal(beforeHydration.unhydratedCount, 1);
    assert.equal(beforeHydration.items[0].isMistake, true);
    assert.equal(beforeHydration.items[0].lastReviewed, 250);
    assert.equal(beforeHydration.items[1].isMistake, false);
    assert.equal(beforeHydration.items[1].lastReviewed, 350);
    assert.equal(beforeHydration.items[1].attempts, 2);

    const afterHydration = collectAnsweredQuestions({
        mistakes,
        progressCache,
        reviews,
        bankQuestions: {
            '藥理｜抗生素': [
                { questionId: 'q4', question: 'Antibiotic Q4', options: { A: '1', B: '2' }, answer: 'B', explanation: 'Beta-lactam' }
            ]
        }
    });
    assert.deepEqual(afterHydration.items.map(m => m.questionId), ['q1', 'q2', 'q4']);
    assert.deepEqual(afterHydration.missingSources, []);
    assert.equal(afterHydration.unhydratedCount, 0);
    assert.equal(afterHydration.items[2].lastSelection, 'B');
    assert.equal(afterHydration.items[2].lastReviewed, 450);

    // Mistake tabs exclude non-mistake answered items; answered tab includes everything.
    assert.deepEqual(filterMistakes(afterHydration.items, { status: 'active' }).map(m => m.questionId), ['q1']);
    assert.deepEqual(filterMistakes(afterHydration.items, { status: 'all' }).map(m => m.questionId), ['q1']);
    assert.deepEqual(filterMistakes(afterHydration.items, { status: 'answered', sort: 'oldest' }).map(m => m.questionId), ['q1', 'q2', 'q4']);
});
