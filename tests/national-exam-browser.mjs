import { chromium } from 'playwright';
import { mkdir, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const fixture = await readFile('tests/fixtures/firebase.js', 'utf8');

await context.addInitScript(() => {
    const mkQ = (id, text, origin) => ({
        questionId: id,
        question: text,
        options: { A: '正確選項', B: '干擾選項' },
        answer: 'A',
        explanation: '',
        origin
    });
    const regKey = '生理學｜B11 考古';
    const neY1 = '_NationalExam_醫學一年份｜115 年第二次國考';
    const neU1 = '_NationalExam_醫學一單元｜解剖學｜115 年第二次國考';
    const neY2 = '_NationalExam_醫學二年份｜100 年第一次國考';
    const nePath100_1 = '_NationalExam_醫學二單元｜病理學｜100 年第一次國考';
    const nePath100_2 = '_NationalExam_醫學二單元｜病理學｜100 年第二次國考';
    const nePath101_1 = '_NationalExam_醫學二單元｜病理學｜101 年第一次國考';
    const nePharm100_1 = '_NationalExam_醫學二單元｜藥理學｜100 年第一次國考';

    const banks = {
        [regKey]: [mkQ('reg1', '一般題庫第一題', 'B11 第 1 題'), mkQ('reg2', '一般題庫第二題', 'B11 第 2 題')],
        [neY1]: [mkQ('ney1_1', '醫學一 115-2 第一題', '出自 115 年第二次醫師國考第 1 題')],
        [neU1]: [mkQ('neu1_1', '解剖學 115-2 第一題', '出自 115 年第二次醫師國考第 1 題')],
        [neY2]: [mkQ('ney2_1', '醫學二 100-1 第一題', '出自 100 年第一次醫師國考第 1 題')],
        [nePath100_1]: [
            mkQ('p100_1_1', '病理 100-1 第一題', '出自 100 年第一次醫師國考第 76 題'),
            mkQ('p100_1_2', '病理 100-1 第二題', '出自 100 年第一次醫師國考第 77 題')
        ],
        [nePath100_2]: [
            mkQ('p100_2_1', '病理 100-2 第一題', '出自 100 年第二次醫師國考第 76 題'),
            mkQ('p100_2_2', '病理 100-2 第二題', '出自 100 年第二次醫師國考第 77 題')
        ],
        [nePath101_1]: [
            mkQ('p101_1_1', '病理 101-1 第一題', '出自 101 年第一次醫師國考第 76 題'),
            mkQ('p101_1_2', '病理 101-1 第二題', '出自 101 年第一次醫師國考第 77 題')
        ],
        [nePharm100_1]: [
            mkQ('ph100_1_1', '藥理 100-1 第一題', '出自 100 年第一次醫師國考第 51 題')
        ]
    };

    const quizCatalog = {
        [regKey]: { count: 2, storageKey: regKey },
        [neY1]: { count: 1, storageKey: neY1, section: 'national-exam', unit: '醫學一年份', examSession: '115 年第二次國考' },
        [neU1]: { count: 1, storageKey: neU1, section: 'national-exam', unit: '醫學一單元', subUnit: '解剖學', examSession: '115 年第二次國考' },
        [neY2]: { count: 1, storageKey: neY2, section: 'national-exam', unit: '醫學二年份', examSession: '100 年第一次國考' },
        [nePath100_1]: { count: 2, storageKey: nePath100_1, section: 'national-exam', unit: '醫學二單元', subUnit: '病理學', examSession: '100 年第一次國考' },
        [nePath100_2]: { count: 2, storageKey: nePath100_2, section: 'national-exam', unit: '醫學二單元', subUnit: '病理學', examSession: '100 年第二次國考' },
        [nePath101_1]: { count: 2, storageKey: nePath101_1, section: 'national-exam', unit: '醫學二單元', subUnit: '病理學', examSession: '101 年第一次國考' },
        [nePharm100_1]: { count: 1, storageKey: nePharm100_1, section: 'national-exam', unit: '醫學二單元', subUnit: '藥理學', examSession: '100 年第一次國考' }
    };

    window.__testDatabase = {
        ...banks,
        quizCatalog,
        progress: {
            'test-user': {
                lastActive: { quizName: regKey, selectedJson: regKey, lastUpdated: 1000 },
                quizzes: {
                    [regKey]: {
                        selectedJson: regKey,
                        examScope: 'library',
                        currentIndex: 1,
                        lastUpdated: 1000,
                        allQuestions: [
                            { ...banks[regKey][0], isAnswered: true, isConfirmed: true, isCorrect: true, userSelection: 'A' },
                            { ...banks[regKey][1], isAnswered: false, isConfirmed: false, isCorrect: null, userSelection: null }
                        ]
                    }
                }
            }
        }
    };
});

await context.route('**/src/services/firebase.js', route => route.fulfill({ contentType: 'text/javascript', body: fixture }));
await context.route(/firebasedatabase|firebaseio|gstatic.com\/firebasejs|generativelanguage/, route => route.abort());

const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));

try {
    await page.goto('http://127.0.0.1:4173', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.querySelectorAll('.bank-folder').length > 0);

    // 1. Sidebar order: 題庫 -> 國考 -> 複習
    const navButtons = await page.locator('.library-shortcuts button:visible').allInnerTexts();
    assert.deepEqual(navButtons.slice(0, 3), ['題庫', '國考', '複習']);

    // 2. Normal 題庫 shows only normal banks and its own Continue card
    const regularFolders = await page.locator('.bank-folder .unit-title').allInnerTexts();
    assert.deepEqual(regularFolders, ['生理學']);
    await page.locator('#continue-section').waitFor({ state: 'visible' });
    assert.match(await page.locator('#continue-title-text').innerText(), /生理學｜B11 考古/);

    // 3. Switch to 國考: independent Continue card (hidden since no national exam started yet) & 4 units
    await page.locator('#homeNationalExam').click();
    await page.waitForFunction(() => document.querySelectorAll('.bank-folder').length === 4);
    const neUnits = await page.locator('.bank-folder .unit-title').allInnerTexts();
    assert.deepEqual(neUnits, ['醫學一年份', '醫學一單元', '醫學二年份', '醫學二單元']);
    assert.equal(await page.locator('#continue-section').isVisible(), false, '國考 should not show normal 題庫 continue card');

    // 4. Enter 醫學二單元 -> click 病理學 -> opens modal with 「全」 + every year and independent progress bars
    await page.locator('.bank-folder', { hasText: '醫學二單元' }).locator('.bank-open').click();
    await page.waitForFunction(() => document.querySelectorAll('.ne-subject-card').length === 2);
    const pathCard = page.locator('.ne-subject-card[data-subject="病理學"]');
    await pathCard.locator('.bank-open').click();
    const subjectModal = page.locator('#nationalExamSubjectModal');
    await subjectModal.waitFor({ state: 'visible' });

    assert.equal(await subjectModal.locator('#nationalExamSubjectUnit').innerText(), '醫學二單元');
    assert.equal(await subjectModal.locator('#nationalExamSubjectTitle').innerText(), '病理學');
    assert.match(await subjectModal.locator('.ne-all-title').innerText(), /病理學（全）/);
    const yearLabels = await subjectModal.locator('.ne-year-title').allInnerTexts();
    assert.deepEqual(yearLabels, ['101 年（第一次）', '100 年']);
    assert.match(await subjectModal.locator('.ne-year-item[data-year="100"] .ne-year-progress').innerText(), /0\/4/);

    // 5. Start 病理學（全）from modal and answer 3 questions (2 from 101-1 + 1 from 100-1)
    await subjectModal.locator('.ne-all-button').click();
    await page.locator('#quizActionModal').waitFor({ state: 'visible' });
    await page.locator('.quiz-order-btn[data-order="sequential"]').click();
    await page.locator('#quizActionRestartBtn').click();
    await page.locator('.quiz-container').waitFor({ state: 'visible' });

    for (let i = 0; i < 3; i++) {
        await page.locator('.option-button').first().click();
        await page.locator('#confirm-btn').click();
        await page.locator('#next-btn').waitFor({ state: 'visible' });
        if (i < 2) await page.locator('#next-btn').click();
    }

    // Return to 國考 -> verify:
    // - Continue card in 國考 shows 病理學（全）(3/6)
    // - Re-opening 病理學 modal shows 101 年 = 2/2 (100%) AND 100 年 = 1/4 (25%) AND 第一次 chip = 1/2!
    await page.locator('.quiz-title').click();
    await page.locator('.start-screen').waitFor({ state: 'visible' });
    await page.locator('#continue-section').waitFor({ state: 'visible' });
    assert.match(await page.locator('#continue-title-text').innerText(), /醫學二單元｜病理學（全）/);
    assert.match(await page.locator('#continue-stats-text').innerText(), /3\/6/);

    await page.locator('.ne-subject-card[data-subject="病理學"] .bank-open').click();
    await subjectModal.waitFor({ state: 'visible' });
    await mkdir('artifacts/qa', { recursive: true });
    await page.screenshot({ path: 'artifacts/qa/national-exam-subject-modal.png' });
    assert.match(await subjectModal.locator('.ne-all-progress').innerText(), /3\/6 \(50%\)/);
    assert.match(await subjectModal.locator('.ne-year-item[data-year="101"] .ne-year-progress').innerText(), /已完成 2\/2/);
    assert.match(await subjectModal.locator('.ne-year-item[data-year="100"] .ne-year-progress').innerText(), /1\/4 \(25%\)/);
    assert.match(await subjectModal.locator('.ne-year-item[data-year="100"] .ne-session-chip').first().innerText(), /第一次 1\/2/);

    // 6. Pick single year 100 年 from modal -> modal shows synced 1/4 progress, and continuing launches 4 questions of 100 年 only
    await subjectModal.locator('.ne-year-item[data-year="100"] .ne-year-open').click();
    await page.locator('#quizActionModal').waitFor({ state: 'visible' });
    assert.match(await page.locator('#quizActionTitle').innerText(), /病理學 · 100 年/);
    assert.match(await page.locator('#quizActionCount').innerText(), /1 \/ 4 題/);
    await page.locator('#quizActionResumeBtn').click();
    await page.locator('.quiz-container').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#progressDots .progress-dot').count(), 4);

    // Return to 國考, then switch back to 題庫 -> verify 題庫's Continue card is STILL 生理學｜B11 考古 (untouched!)
    await page.locator('.quiz-title').click();
    await page.locator('.start-screen').waitFor({ state: 'visible' });
    await page.locator('#homeLibrary').click();
    await page.waitForFunction(() => document.querySelectorAll('.bank-folder').length === 1);
    await page.locator('#continue-section').waitFor({ state: 'visible' });
    assert.match(await page.locator('#continue-title-text').innerText(), /生理學｜B11 考古/);
    assert.match(await page.locator('#continue-stats-text').innerText(), /1\/2/);

    assert.deepEqual(errors, []);
    console.log('National exam browser verification passed.');
} finally {
    await browser.close();
}
