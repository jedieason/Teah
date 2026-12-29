import test from 'node:test';
import assert from 'node:assert/strict';
import { isNationalExamBank, stripBankPrefixes } from '../src/shared/banks.js';
import {
    buildSyncedResumeState,
    collectSyncedAnsweredMap,
    computeBanksSyncedProgress,
    formatNationalExamTitle,
    groupNationalExamSubUnits,
    isNationalExamProgress,
    isNationalExamSearchIndexedBank,
    nationalExamAllStorageKey,
    nationalExamYearStorageKey,
    parseCompositeNationalExamKey,
    parseExamSession,
    parseNationalExamBank
} from '../src/shared/national-exam.js';
import { createQuestionIndex } from '../src/features/search/model.js';
import { createSearchLoader } from '../src/features/search/loader.js';
import { createContentService } from '../scripts/agent/content.mjs';
import { createHash } from 'node:crypto';

test('national exam prefix and scope detection isolates national exam banks from regular and archived banks', () => {
    const catalog = {
        '生理學｜B10 考古': { count: 20, storageKey: '生理學｜B10 考古' },
        '_Archive_病理學｜B09 考古': { count: 15, storageKey: '病理學｜B09 考古' },
        '_NationalExam_醫學一年份｜115 年第二次國考': { count: 100, storageKey: '_NationalExam_醫學一年份｜115 年第二次國考', section: 'national-exam', unit: '醫學一年份', examSession: '115 年第二次國考' },
        '_NationalExam_醫學二單元｜病理學｜100 年第一次國考': { count: 25, storageKey: '_NationalExam_醫學二單元｜病理學｜100 年第一次國考', section: 'national-exam', unit: '醫學二單元', subUnit: '病理學', examSession: '100 年第一次國考' }
    };
    assert.equal(isNationalExamBank('生理學｜B10 考古', catalog), false);
    assert.equal(isNationalExamBank('_Archive_病理學｜B09 考古', catalog), false);
    assert.equal(isNationalExamBank('_NationalExam_醫學一年份｜115 年第二次國考', catalog), true);
    assert.equal(isNationalExamBank('_NationalExam_醫學二單元｜病理學｜100 年第一次國考', catalog), true);
    assert.equal(stripBankPrefixes('_NationalExam_醫學二單元｜病理學｜100 年第一次國考'), '醫學二單元｜病理學｜100 年第一次國考');
    assert.equal(formatNationalExamTitle('_NationalExam_醫學二單元｜病理學｜100 年第一次國考', catalog), '醫學二單元｜病理學 · 100 年第一次國考');
    assert.equal(isNationalExamSearchIndexedBank('_NationalExam_醫學一年份｜115 年第二次國考', catalog), true);
    assert.equal(isNationalExamSearchIndexedBank('_NationalExam_醫學二單元｜病理學｜100 年第一次國考', catalog), false);
});

test('parseExamSession and groupNationalExamSubUnits order subjects canonically and years newest-first', () => {
    assert.deepEqual(parseExamSession('100 年第一次國考'), {
        raw: '100 年第一次國考', year: '100', yearNumber: 100, yearLabel: '100 年', term: 1, termLabel: '第一次'
    });
    assert.deepEqual(parseExamSession('096 年第二次國考'), {
        raw: '096 年第二次國考', year: '096', yearNumber: 96, yearLabel: '96 年', term: 2, termLabel: '第二次'
    });
    const k100_1 = '_NationalExam_醫學二單元｜病理學｜100 年第一次國考';
    const k100_2 = '_NationalExam_醫學二單元｜病理學｜100 年第二次國考';
    const k115_1 = '_NationalExam_醫學二單元｜病理學｜115 年第一次國考';
    const kPharm = '_NationalExam_醫學二單元｜藥理學｜100 年第一次國考';
    const catalog = {
        [k100_1]: { count: 25, section: 'national-exam', unit: '醫學二單元', subUnit: '病理學', examSession: '100 年第一次國考' },
        [k100_2]: { count: 25, section: 'national-exam', unit: '醫學二單元', subUnit: '病理學', examSession: '100 年第二次國考' },
        [k115_1]: { count: 25, section: 'national-exam', unit: '醫學二單元', subUnit: '病理學', examSession: '115 年第一次國考' },
        [kPharm]: { count: 25, section: 'national-exam', unit: '醫學二單元', subUnit: '藥理學', examSession: '100 年第一次國考' }
    };
    const grouped = groupNationalExamSubUnits('醫學二單元', Object.keys(catalog), catalog);
    assert.deepEqual(grouped.map(g => g.subUnit), ['病理學', '藥理學']);
    assert.equal(grouped[0].totalQuestions, 75);
    assert.deepEqual(grouped[0].years.map(y => y.year), ['115', '100']);
    assert.equal(grouped[0].years[1].totalQuestions, 50);
    assert.deepEqual(grouped[0].years[1].sessions.map(s => s.termLabel), ['第一次', '第二次']);
    assert.equal(parseNationalExamBank(k100_1, catalog).subUnit, '病理學');
});

test('progress from 全 syncs into individual years and sessions without double counting', () => {
    const k100_1 = '_NationalExam_醫學二單元｜病理學｜100 年第一次國考';
    const k100_2 = '_NationalExam_醫學二單元｜病理學｜100 年第二次國考';
    const k101_1 = '_NationalExam_醫學二單元｜病理學｜101 年第一次國考';
    const allKey = nationalExamAllStorageKey('醫學二單元', '病理學');
    const year100Key = nationalExamYearStorageKey('醫學二單元', '病理學', '100');
    assert.equal(parseCompositeNationalExamKey(allKey).kind, 'all');
    assert.equal(parseCompositeNationalExamKey(year100Key).yearNumber, 100);

    const catalog = {
        [k100_1]: { count: 4, storageKey: k100_1, section: 'national-exam', unit: '醫學二單元', subUnit: '病理學', examSession: '100 年第一次國考' },
        [k100_2]: { count: 4, storageKey: k100_2, section: 'national-exam', unit: '醫學二單元', subUnit: '病理學', examSession: '100 年第二次國考' },
        [k101_1]: { count: 4, storageKey: k101_1, section: 'national-exam', unit: '醫學二單元', subUnit: '病理學', examSession: '101 年第一次國考' }
    };

    const progressCache = {
        // User answered 2 questions of 100-1 and 1 question of 100-2 inside "全"
        [allKey]: {
            selectedJson: allKey,
            progressKey: allKey,
            examScope: 'national-exam',
            lastUpdated: 200,
            allQuestions: [
                { questionId: 'q100_1_1', sourcePath: k100_1, originalIndex: 0, question: 'Q1', options: { A: '1', B: '2' }, answer: 'A', isAnswered: true, isCorrect: true, userSelection: 'A' },
                { questionId: 'q100_1_2', sourcePath: k100_1, originalIndex: 1, question: 'Q2', options: { A: '1', B: '2' }, answer: 'B', isAnswered: true, isCorrect: false, userSelection: 'A' },
                { questionId: 'q100_2_1', sourcePath: k100_2, originalIndex: 0, question: 'Q3', options: { A: '1', B: '2' }, answer: 'A', isAnswered: true, isCorrect: true, userSelection: 'A' },
                { questionId: 'q101_1_1', sourcePath: k101_1, originalIndex: 0, question: 'Q4', options: { A: '1', B: '2' }, answer: 'A', isAnswered: false }
            ]
        },
        // User also answered q100_1_1 (overlap!) and q100_1_3 (new!) directly in 100-1
        [k100_1]: {
            selectedJson: k100_1,
            examScope: 'national-exam',
            lastUpdated: 150,
            allQuestions: [
                { questionId: 'q100_1_1', sourcePath: k100_1, originalIndex: 0, question: 'Q1', options: { A: '1', B: '2' }, answer: 'A', isAnswered: true, isCorrect: true, userSelection: 'A' },
                { questionId: 'q100_1_3', sourcePath: k100_1, originalIndex: 2, question: 'Q3b', options: { A: '1', B: '2' }, answer: 'A', isAnswered: true, isCorrect: true, userSelection: 'A' }
            ]
        }
    };

    const bankKeys = [k100_1, k100_2, k101_1];
    const answeredByBank = collectSyncedAnsweredMap({ unit: '醫學二單元', subUnit: '病理學', bankKeys, catalog, progressCache });

    // 100-1 has 3 unique answered (q1, q2 from 全; q3 from direct; q1 deduplicated!)
    assert.deepEqual(
        computeBanksSyncedProgress({ unit: '醫學二單元', subUnit: '病理學', bankKeys: [k100_1], catalog, progressCache, answeredByBank }),
        { done: 3, total: 4, percent: 75 }
    );
    // 100-2 has 1 answered from 全
    assert.deepEqual(
        computeBanksSyncedProgress({ unit: '醫學二單元', subUnit: '病理學', bankKeys: [k100_2], catalog, progressCache, answeredByBank }),
        { done: 1, total: 4, percent: 25 }
    );
    // Year 100 combined (100-1 + 100-2) has 4/8 = 50%
    assert.deepEqual(
        computeBanksSyncedProgress({ unit: '醫學二單元', subUnit: '病理學', bankKeys: [k100_1, k100_2], catalog, progressCache, answeredByBank }),
        { done: 4, total: 8, percent: 50 }
    );
    // Year 101 has 0/4 = 0%
    assert.deepEqual(
        computeBanksSyncedProgress({ unit: '醫學二單元', subUnit: '病理學', bankKeys: [k101_1], catalog, progressCache, answeredByBank }),
        { done: 0, total: 4, percent: 0 }
    );
    // 全 has 4/12 = 33%
    assert.deepEqual(
        computeBanksSyncedProgress({ unit: '醫學二單元', subUnit: '病理學', bankKeys, catalog, progressCache, answeredByBank }),
        { done: 4, total: 12, percent: 33 }
    );

    // Synced resume for 100-2 hydrates the 1 question answered inside 全 and jumps to index 1
    const qMap = new Map([
        [k100_2, [
            { questionId: 'q100_2_1', question: 'Q3', options: { A: '1', B: '2' }, answer: 'A' },
            { questionId: 'q100_2_2', question: 'Q4', options: { A: '1', B: '2' }, answer: 'B' }
        ]]
    ]);
    const resumed = buildSyncedResumeState([k100_2], qMap, answeredByBank);
    assert.equal(resumed.currentIndex, 1);
    assert.equal(resumed.allQuestions[0].isAnswered, true);
    assert.equal(resumed.allQuestions[1].isAnswered, false);

    assert.equal(isNationalExamProgress(allKey, progressCache[allKey], catalog), true);
    assert.equal(isNationalExamProgress('生理學｜B10 考古', { selectedJson: '生理學｜B10 考古' }, catalog), false);
});

test('search scope isolates library, national-exam, and archive and skips duplicate unit banks during national-exam search', async () => {
    const index = createQuestionIndex();
    const q = text => ({ question: text, options: { A: '甲', B: '乙' }, answer: 'A', explanation: '' });
    index.replaceBank('生理學｜B10', [q('心輸出量公式')]);
    index.replaceBank('_NationalExam_醫學一年份｜115 年第一次國考', [q('心輸出量國考題')]);
    index.replaceBank('_Archive_舊題庫｜B08', [q('心輸出量典藏題')]);

    assert.equal(index.search('心輸出量', { scope: 'library' }).length, 1);
    assert.equal(index.search('心輸出量', { scope: 'national-exam' }).length, 1);
    assert.equal(index.search('心輸出量', { scope: 'archive' }).length, 1);

    const loadedPaths = [];
    const loader = createSearchLoader({
        readBank: async path => { loadedPaths.push(path); return [q('肝臟病理')]; },
        yieldTask: async () => {}
    });
    loader.resetForUser('u1');
    loader.setCatalog({
        '生理學｜B10': { count: 1 },
        '_NationalExam_醫學二年份｜115 年第一次國考': { count: 1, section: 'national-exam', unit: '醫學二年份' },
        '_NationalExam_醫學二單元｜病理學｜115 年第一次國考': { count: 1, section: 'national-exam', unit: '醫學二單元', subUnit: '病理學' },
        '_Archive_舊題庫｜B08': { count: 1 }
    });
    const neRes = await loader.load('national-exam');
    assert.deepEqual(loadedPaths, ['_NationalExam_醫學二年份｜115 年第一次國考']);
    assert.equal(neRes.index.search('肝臟病理', { scope: 'national-exam' }).length, 1);
});

test('agent content service imports national-exam banks with prefix, metadata and optional empty explanation', async () => {
    const data = { quizCatalog: {} };
    const getVersion = value => value === null ? 'null_etag' : `"${createHash('sha256').update(JSON.stringify(value)).digest('hex')}"`;
    const db = {
        async read(path) { const value = structuredClone(data[path] ?? null); return { value, version: getVersion(value) }; },
        async put(path, value, version) { if (getVersion(data[path] ?? null) !== version) throw new Error('conflict'); data[path] = structuredClone(value); }
    };
    const agent = createContentService(db);
    const result = await agent.import({
        apply: true,
        banks: [{
            title: '醫學二單元｜病理學｜100 年第一次國考',
            section: 'national-exam',
            unit: '醫學二單元',
            subUnit: '病理學',
            examSession: '100 年第一次國考',
            questions: [{
                question: '小葉中心性肺氣腫主要病變發生於何處？',
                options: { A: '呼吸性細支氣管', B: '終末細支氣管' },
                answer: 'A',
                explanation: '',
                origin: '出自 100 年第一次醫師國考第 76 題'
            }]
        }]
    });
    assert.equal(result.banks[0].key, '_NationalExam_醫學二單元｜病理學｜100 年第一次國考');
    assert.equal(result.banks[0].status, 'created');
    assert.equal(data.quizCatalog['_NationalExam_醫學二單元｜病理學｜100 年第一次國考'].section, 'national-exam');
    assert.equal(data.quizCatalog['_NationalExam_醫學二單元｜病理學｜100 年第一次國考'].subUnit, '病理學');
});
