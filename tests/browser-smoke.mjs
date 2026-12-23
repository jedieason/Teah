import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const fixture = await readFile(new URL('./fixtures/firebase.js', import.meta.url), 'utf8');
const questions = [
    { question: '下列關於抽胸水檢查的敘述何者正確？', options: { A: 'Eosinophilia 代表乳糜胸', B: 'pH < 6.5，代表食道破裂' }, answer: 'B', explanation: 'Esophageal rupture 通常伴隨胸水 pH 降低。', origin: 'B10 區段考 第 3 題' },
    { question: 'In real-time PCR, samples A and B have Ct values of 25 and 30. What is the ratio A:B?', answer: ['32:1'], explanation: '每次 PCR 循環，DNA 量加倍，差距為 $2^5 = 32$ 倍。', origin: 'B10 區段考 第 2 題' }
];
const bank = '檢驗醫學區段一｜B10 考古'; const bank2 = '藥理區段一｜B09 考古';
const bank3 = '生理區段一｜B11 考古';
const archivedBank = '生理學實驗｜B09';
const db = { API_KEY: 'test-only', [bank]: questions, [bank2]: [{ question: '選出正確的敘述。', options: { A: '第一項', B: '第二項', C: '第三項' }, answer: ['A', 'B'] }],
    [bank3]: [
        { questionId: 'phys_1', question: '心室去極化對應心電圖哪一波？', options: { A: 'P 波', B: 'QRS 波' }, answer: 'B', explanation: 'QRS complex 代表心室去極化。' },
        { questionId: 'phys_2', question: '心房去極化對應心電圖哪一波？', options: { A: 'P 波', B: 'T 波' }, answer: 'A', explanation: 'P wave 代表心房去極化。' }
    ],
    ['_Archive_' + archivedBank]: [{ question: '這是典藏題庫的題目', answer: 'A' }],
    quizCatalog: { [bank]: { count: 2 }, [bank2]: { count: 1 }, [bank3]: { count: 2 }, ['_Archive_' + archivedBank]: { count: 1, storageKey: archivedBank } },
    mistakes: { 'test-user': { [bank]: { old: { ...questions[0], originalIndex: 0, count: 3, lastMistake: 1788681600000, lastSelection: 'A' }, fill: { ...questions[1], originalIndex: 1, count: 1, lastMistake: 1788595200000 } }, [bank2]: { multi: { question: '選出正確的敘述。', options: { A: '第一項', B: '第二項', C: '第三項' }, answer: ['A', 'B'], originalIndex: 0, count: 2, lastMistake: 1788508800000 } }, [archivedBank]: { arch: { question: '這是典藏題庫的題目', count: 5, lastMistake: 1788400000000 } } } },
    learning: { 'test-user': { reviews: { phys_2: { lastAt: 1788768000000, lastCorrect: true, attempts: 1, streak: 1, sourcePath: bank3, events: { ev_p2: { eventId: 'ev_p2', questionId: 'phys_2', isCorrect: true, selectedAnswer: 'A', submittedAt: 1788768000000, sourcePath: bank3 } } } } } },
    progress: { 'test-user': { quizzes: { [bank]: { selectedJson: bank, currentIndex: 0, lastUpdated: 100, allQuestions: questions.map((q, i) => ({ ...q, originalIndex: i, isAnswered: i === 0, isConfirmed: i === 0, isCorrect: i === 0, isFillBlank: !q.options, userSelection: i === 0 ? 'B' : null })) }, [bank3]: { selectedJson: bank3, currentIndex: 1, lastUpdated: 1788700000000, allQuestions: [{ questionId: 'phys_1', question: '心室去極化對應心電圖哪一波？', options: { A: 'P 波', B: 'QRS 波' }, answer: 'B', explanation: 'QRS complex 代表心室去極化。', originalIndex: 0, isAnswered: true, isConfirmed: true, isCorrect: true, isFillBlank: false, userSelection: 'B' }] } } } } };
await context.addInitScript(value => {
    window.__testDatabase = value;
    window.__simulateUncachedTransactions = true;
}, db);
await context.route('**/src/services/firebase.js', route => route.fulfill({ contentType: 'text/javascript', body: fixture }));
// Fail closed if another module accidentally requests a production backend.
await context.route(/firebasedatabase|firebaseio|googleapis.com\/identity|gstatic.com\/firebasejs/, route => route.abort());
let reviewRequests = 0;
await context.route('https://generativelanguage.googleapis.com/**', async route => {
    const request = route.request().postDataJSON();
    assert.equal(request.generationConfig.responseMimeType, 'application/json');
    const promptText = request.contents?.[0]?.parts?.[0]?.text || '';
    if (promptText.includes('【學生作答】') || request.systemInstruction?.parts?.[0]?.text?.includes('醫學考試閱卷評分助理')) {
        return route.fulfill({
            contentType: 'application/json',
            body: JSON.stringify({
                candidates: [{
                    finishReason: 'STOP',
                    content: {
                        parts: [{
                            text: JSON.stringify({
                                score: 0,
                                feedback: '計算錯誤，Ct 差距 5 循環應為 32 倍差距（2^5），而非 16:1。'
                            })
                        }]
                    }
                }]
            })
        });
    }

    reviewRequests++;
    if (reviewRequests === 1) return route.fulfill({ status: 503, body: '{}' });
    const input = JSON.parse(request.contents[0].parts[0].text);
    assert.equal(input.sources.length, 2);
    const flashcardDeck = {
        title: '檢驗醫學錯題字卡',
        description: '依測驗錯題整理',
        termLanguage: 'zh-TW',
        definitionLanguage: 'zh-TW',
        cards: [
            {
                term: 'PCR Ct 相差 5 循環',
                definition: '理想倍增條件下，起始模板量相差 32 倍。',
                termAliases: [],
                definitionAliases: [],
                sourceIds: [input.sources[0].id]
            },
            {
                term: '胸水細胞學判讀',
                definition: '單一細胞變化不足以確認病因，嗜酸性球增加不等於乳糜胸。',
                termAliases: [],
                definitionAliases: [],
                sourceIds: [input.sources[1].id]
            }
        ]
    };
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(flashcardDeck) }] } }] }) });
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await mkdir('artifacts/qa', { recursive: true });
try {
    await page.goto('http://127.0.0.1:4173', { waitUntil: 'networkidle' });
    await page.locator('.unit-card').first().waitFor();
    assert.equal(await page.locator('.unit-card').count(), 3);
    assert.equal((await page.locator('#homeMistakes').innerText()).trim(), '複習');
    await page.screenshot({ path: 'artifacts/qa/home-desktop.png', fullPage: true });
    await page.locator('#controlsMenuBtn').click();
    await page.locator('#menuAddQuiz').click();
    const dialogBox = await page.locator('#uploadModal .md3-dialog').boundingBox();
    const closeBox = await page.locator('#uploadModal .dialog-close').boundingBox();
    assert.ok(closeBox.x > dialogBox.x + dialogBox.width / 2 && closeBox.x + closeBox.width < dialogBox.x + dialogBox.width);
    assert.ok(closeBox.y >= dialogBox.y && closeBox.y + closeBox.height < dialogBox.y + 70);
    assert.ok(await page.locator('#uploadModal .md3-dialog-actions .modal-close').isVisible());
    await page.screenshot({ path: 'artifacts/qa/upload-dialog-desktop.png', fullPage: true });
    await page.locator('#uploadModal .dialog-close').click();
    await page.locator('#homeMistakes').click();
    await page.locator('.review-card').first().waitFor();
    assert.equal((await page.locator('#mistakeViewTitle').innerText()).trim(), '複習');
    assert.equal(await page.locator('.review-card').count(), 3);
    // Switching to "曾作答" shows both mistakes and previously answered correct questions (from progress and hydrated learning.reviews).
    await page.locator('[data-mistake-status="answered"]').click();
    await page.waitForFunction(() => document.querySelectorAll('#mistakeListContent .review-card').length === 5);
    assert.equal(await page.locator('.review-card', { hasText: '心室去極化' }).locator('.review-count.is-correct').innerText(), '已答對');
    assert.equal(await page.locator('.review-card', { hasText: '心房去極化' }).locator('.review-count.is-correct').innerText(), '已答對');
    assert.equal(await page.locator('.review-card', { hasText: '心室去極化' }).locator('.review-footer button').count(), 0);
    await page.locator('[data-mistake-status="active"]').click();
    assert.equal(await page.locator('.review-card').count(), 3);
    assert.equal((await page.locator('#closeMistakeViewBtn').innerText()).trim(), '關閉');
    assert.equal(await page.locator('#mistakeSubject').isVisible(), false);
    await page.locator('#mistakeSubjectTrigger').click();
    await page.screenshot({ path: 'artifacts/qa/notebook-menu-desktop.png', fullPage: true });
    await page.getByRole('option', { name: '檢驗醫學區段一', exact: true }).click();
    assert.equal(await page.locator('.review-card').count(), 2);
    await page.getByRole('option', { name: '藥理區段一', exact: true }).click();
    assert.equal(await page.locator('.review-card').count(), 3);
    assert.equal(await page.locator('#mistakeSubjectTrigger').innerText(), '檢驗醫學區段一、藥理區段一');
    await page.getByRole('option', { name: '全部科目', exact: true }).click();
    assert.equal(await page.locator('.review-card').count(), 3);
    await page.locator('#mistakeSubjectTrigger').click();
    assert.equal(await page.locator('#mistakeSort').inputValue(), 'oldest');
    assert.equal((await page.locator('#mistakeSortTrigger').innerText()).trim(), '最久未回顧');
    await page.locator('#mistakeSortTrigger').focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#mistakeSort').inputValue(), 'recent');
    await page.locator('#mistakeSortTrigger').click();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#mistakeView').isVisible(), true);
    await page.locator('#mistakeSortTrigger').click();
    await page.getByRole('option', { name: '最近答錯', exact: true }).click();
    assert.equal(await page.locator('.review-card').count(), 3);
    assert.equal(await page.locator('.review-card', { hasText: '這是典藏題庫的題目' }).count(), 0);
    assert.equal(await page.locator('.review-answer[open]').count(), 0);
    // Auto-show answers and height stability
    const optBefore = await page.locator('.review-card .review-option.is-answer').first().boundingBox();
    assert.equal(await page.evaluate(() => document.querySelector('#mistakeView').classList.contains('notebook-show-answers')), false);
    await page.locator('#mistakeShowAnswerTrigger').click();
    await page.getByRole('option', { name: '自動顯示答案', exact: true }).click();
    assert.equal(await page.evaluate(() => document.querySelector('#mistakeView').classList.contains('notebook-show-answers')), true);
    await page.waitForFunction(() => {
        const bg = getComputedStyle(document.querySelector('.review-card .review-option.is-answer')).backgroundColor;
        return bg.includes('232') || bg.includes('rgb(232, 240, 254)');
    });
    const optAfter = await page.locator('.review-card .review-option.is-answer').first().boundingBox();
    assert.equal(optAfter.height, optBefore.height);
    const bg = await page.locator('.review-card .review-option.is-answer').first().evaluate(el => getComputedStyle(el).backgroundColor);
    assert.match(bg, /232,\s*240,\s*254|#e8f0fe/);

    // Test scroll auto-hide bottom bar
    await page.evaluate(() => {
        const sc = document.getElementById('mistakeScrollContainer');
        sc.scrollTop = 200;
        sc.dispatchEvent(new Event('scroll'));
    });
    assert.equal(await page.evaluate(() => document.querySelector('.notebook-bottom').classList.contains('is-hidden')), true);
    await page.evaluate(() => {
        const sc = document.getElementById('mistakeScrollContainer');
        sc.scrollTop = 50;
        sc.dispatchEvent(new Event('scroll'));
    });
    assert.equal(await page.evaluate(() => document.querySelector('.notebook-bottom').classList.contains('is-hidden')), false);

    // Switch back to hidden
    await page.locator('#mistakeShowAnswerTrigger').click();
    await page.getByRole('option', { name: '隱藏答案', exact: true }).click();
    assert.equal(await page.evaluate(() => document.querySelector('#mistakeView').classList.contains('notebook-show-answers')), false);

    await page.locator('#mistakeSearch').fill('PCR');
    assert.equal(await page.locator('.review-card').count(), 1);
    await page.locator('#mistakeSearch').fill('');
    await page.locator('.review-answer summary').first().click();
    const starBtn = page.locator('.review-card .review-star-btn').first();
    assert.equal(await starBtn.getAttribute('aria-label'), '標記星號');
    await starBtn.click();
    await page.waitForFunction(() => document.querySelector('.review-card .review-star-btn')?.classList.contains('active'));
    assert.equal(await starBtn.getAttribute('aria-label'), '取消星號');
    assert.equal(await page.evaluate(() => window.__testDatabase?.progress?.['test-user']?.starred?.length), 1);
    await starBtn.click();
    await page.waitForFunction(() => !document.querySelector('.review-card .review-star-btn')?.classList.contains('active'));
    assert.equal(await starBtn.getAttribute('aria-label'), '標記星號');
    assert.equal(await page.evaluate(() => window.__testDatabase?.progress?.['test-user']?.starred?.length), 0);
    await page.screenshot({ path: 'artifacts/qa/notebook-desktop.png', fullPage: true });
    // Status changes move the row without deleting history; reversing is available.
    await page.locator('.review-footer button').first().click();
    await page.waitForFunction(() => document.querySelectorAll('.review-card').length === 2);
    await page.locator('[data-mistake-status="mastered"]').click();
    assert.equal(await page.locator('.review-card').count(), 1);
    await page.locator('.review-footer button').first().click();
    await page.locator('[data-mistake-status="active"]').click();
    await page.locator('#mistakeSelectAll').check();
    assert.match(await page.locator('#mistakePracticeBtn').innerText(), /3/);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: 'artifacts/qa/notebook-mobile.png', fullPage: true });
    await page.locator('#mistakeQuizTrigger').click();
    assert.equal(await page.locator('#mistakeQuizListbox [role="option"]', { hasText: '生理學實驗' }).count(), 0);
    const popupBox = await page.locator('#mistakeQuizListbox').boundingBox();
    assert.ok(popupBox.x >= 0 && popupBox.x + popupBox.width <= 390);
    await page.screenshot({ path: 'artifacts/qa/notebook-menu-mobile.png', fullPage: true });
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.querySelector('#mistakeView').scrollWidth > innerWidth), false);
    await page.evaluate(() => { document.documentElement.classList.add('dark-mode'); document.body.classList.add('dark-mode'); });
    await page.screenshot({ path: 'artifacts/qa/notebook-dark-mobile.png', fullPage: true });
    await page.evaluate(() => { document.documentElement.classList.remove('dark-mode'); document.body.classList.remove('dark-mode'); });
    await page.locator('#mistakePracticeBtn').click();
    await page.locator('.quiz-container').waitFor({ state: 'visible' });
    const optABox = await page.locator('.option-button[data-option="A"]').boundingBox();
    await page.mouse.move(optABox.x + 10, optABox.y + optABox.height / 2);
    await page.mouse.down();
    await page.mouse.move(optABox.x + optABox.width - 10, optABox.y + optABox.height / 2);
    await page.mouse.up();
    const draggedText = await page.evaluate(() => window.getSelection().toString());
    assert.ok(draggedText.length > 0);
    assert.equal(await page.locator('.option-button[data-option="A"]').evaluate(el => el.classList.contains('selected')), false);
    await page.locator('.option-button[data-option="A"]').click();
    // Verify Enter does not switch to option B even if option B has focus
    await page.locator('.option-button[data-option="B"]').focus();
    await page.keyboard.press('Enter');
    // Option A was confirmed, not B
    assert.equal(await page.locator('.option-button[data-option="A"]').evaluate(el => el.classList.contains('selected')), true);
    assert.equal(await page.locator('.option-button[data-option="B"]').evaluate(el => el.classList.contains('selected')), false);
    // A second programmatic click must not change counters or the Firebase record.
    await page.locator('#confirm-btn').dispatchEvent('click');
    await page.waitForFunction(bank => window.__testDatabase.mistakes['test-user'][bank].old.count === 4, bank);
    assert.equal(await page.locator('#wrong').innerText(), '1');
    await page.screenshot({ path: 'artifacts/qa/answer-mobile.png', fullPage: true });
    // Verify Enter on copy-btn does not trigger copy alert but proceeds to next question
    await page.locator('#copy-btn').focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#customAlert').evaluate(el => el.classList.contains('show')), false);
    await page.locator('#fillblank-input').fill('16:1');
    await page.locator('#confirm-btn').click();
    await page.locator('#next-btn').click();
    await page.locator('.option-button[data-option="A"]').click();
    await page.locator('.option-button[data-option="B"]').click();
    await page.locator('#confirm-btn').click();
    await page.locator('#next-btn').click();
    await page.locator('.results-container').waitFor();
    assert.ok((await page.locator('.results-actions button').first().boundingBox()).height >= 48);
    assert.deepEqual(
        await page.locator('.results-actions button').evaluateAll(els => els.map(el => ({ text: el.textContent.trim(), className: el.className }))),
        [
            { text: '重做錯題', className: 'primary-button' },
            { text: '返回題庫', className: 'secondary-button' },
            { text: '下載答題紀錄', className: 'secondary-button' }
        ]
    );
    assert.equal(await page.locator('.results-actions').getByText('製作 Flashcard').count(), 0);
    assert.equal(await page.locator('.results-container').getByText('觀念回顧').count(), 0);
    const downloadBtn = page.locator('#downloadRecordBtn');
    assert.equal(await downloadBtn.isVisible(), true);
    assert.ok((await downloadBtn.boundingBox()).height >= 48);
    const [recordDownload] = await Promise.all([
        page.waitForEvent('download'),
        downloadBtn.click()
    ]);
    assert.equal(recordDownload.suggestedFilename(), '錯題複習.json');
    const downloadChunks = [];
    for await (const chunk of await recordDownload.createReadStream()) downloadChunks.push(chunk);
    const downloadedJson = JSON.parse(Buffer.concat(downloadChunks).toString('utf8'));
    assert.equal(downloadedJson.title, '錯題複習');
    assert.ok(downloadedJson.questions.length >= 2);
    assert.ok('isCorrect' in downloadedJson.questions[0]);
    assert.ok('userAnswer' in downloadedJson.questions[0]);
    assert.ok('correctAnswer' in downloadedJson.questions[0]);
    const makeCardsBtn = page.getByRole('button', { name: '製作字卡' });
    assert.equal(await makeCardsBtn.isVisible(), true);
    assert.equal(reviewRequests, 0, 'flashcards should not generate automatically until button clicked');
    await makeCardsBtn.click();
    await page.getByRole('button', { name: '重新生成字卡' }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: '重新生成字卡' }).click();
    await page.locator('.review-flashcard-item').first().waitFor();
    assert.equal(await page.locator('.review-flashcard-item').count(), 2);
    assert.equal(reviewRequests, 2, 'one generation request per attempt, not one per question');
    assert.match(await page.locator('.review-flashcards-status').innerText(), /2 張重點字卡/);
    assert.equal(await page.getByRole('button', { name: '加入字卡集' }).isVisible(), true);
    assert.equal(await page.getByRole('button', { name: '併入既有字卡' }).isVisible(), true);
    assert.equal(await makeCardsBtn.isVisible(), false);
    assert.equal(await page.locator('.results-container').evaluate(n => n.scrollWidth > n.clientWidth), false);
    await page.locator('.review-flashcard-item').first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'artifacts/qa/results-mobile.png', fullPage: true });
    await page.evaluate(() => document.documentElement.classList.add('dark-mode'));
    await page.screenshot({ path: 'artifacts/qa/results-dark-mobile.png', fullPage: true });
    await page.evaluate(() => document.documentElement.classList.remove('dark-mode'));
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.screenshot({ path: 'artifacts/qa/results-desktop.png', fullPage: true });
    assert.equal(await page.evaluate(bank => window.__testDatabase.progress['test-user'].quizzes[bank].currentIndex, bank), 0, 'practice must not overwrite normal progress');
    // Reload uses the isolated fixture again. Resume dialog must be offered after a saved answer.
    page.on('dialog', dialog => dialog.accept());
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('.unit-card').filter({ hasText: '檢驗醫學' }).click();
    await page.locator('.unit-card').first().click();
    await page.locator('#quizActionResumeBtn').waitFor({ state: 'visible' });
    assert.ok((await page.locator('#quizActionResumeBtn').boundingBox()).height >= 48);
    await page.screenshot({ path: 'artifacts/qa/resume-dialog-desktop.png', fullPage: true });
    await page.locator('#quizActionResumeBtn').click();
    await page.locator('.quiz-container').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#correct').innerText(), '1');
    // Failed writes stay ordered and retry once when the connection returns.
    await page.locator('.quiz-title').click();
    await page.locator('#homeMistakes').click();
    await page.locator('#mistakeSearch').fill('胸水');
    await page.locator('#mistakePracticeBtn').click();
    await page.evaluate(() => { window.__failWrites = true; });
    await page.locator('.option-button[data-option="A"]').click();
    await page.locator('#confirm-btn').click();
    await page.waitForFunction(() => document.querySelector('.sync-status').textContent.includes('尚未同步'));
    assert.equal(await page.evaluate(bank => window.__testDatabase.mistakes['test-user'][bank].old.count, bank), 3);
    await page.evaluate(() => { window.__failWrites = false; window.dispatchEvent(new Event('online')); });
    await page.waitForFunction(bank => window.__testDatabase.mistakes['test-user'][bank].old.count === 4, bank);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    assert.equal(await page.evaluate(bank => window.__testDatabase.mistakes['test-user'][bank].old.count, bank), 4);
    // Repeated successful practice updates lastReviewed and moves only this question to mastered.
    const todayLabel = new Intl.DateTimeFormat('zh-TW', { month: 'numeric', day: 'numeric' }).format(Date.now());
    for (let attempt = 0; attempt < 2; attempt++) {
        await page.locator('.quiz-title').click();
        await page.locator('#homeMistakes').click();
        if (attempt === 1) {
            await page.locator('#mistakeSortTrigger').click();
            await page.getByRole('option', { name: '最久未回顧', exact: true }).click();
            assert.match(await page.locator('.review-card').last().locator('.review-question').innerText(), /抽胸水/);
            assert.match(await page.locator('.review-card').last().locator('.review-footer span').innerText(), new RegExp(`上次回顧 ${todayLabel} · 連續答對 1 次`));
        }
        await page.locator('#mistakeSearch').fill('胸水');
        await page.locator('#mistakePracticeBtn').click();
        await page.locator('.option-button[data-option="B"]').click();
        await page.locator('#confirm-btn').click();
        await page.waitForFunction(({ bank, count }) => window.__testDatabase.mistakes['test-user'][bank].old.correctStreak === count, { bank, count: attempt + 1 });
    }
    assert.equal(await page.evaluate(bank => window.__testDatabase.mistakes['test-user'][bank].old.status, bank), 'mastered');
    assert.ok(await page.evaluate(bank => window.__testDatabase.mistakes['test-user'][bank].old.lastReviewed > 1788681600000, bank));
    await page.locator('.quiz-title').click();
    await page.evaluate(() => { window.__failReads = ['mistakes/']; });
    await page.locator('#homeMistakes').click();
    await page.waitForFunction(() => document.getElementById('mistakeSummary').textContent.includes('同步失敗'));
    await page.evaluate(() => { window.__failReads = []; });
    await page.locator('#mistakeSummary button').click();
    await page.locator('#mistakeView[aria-busy="false"]').waitFor();
    await page.locator('#closeMistakeViewBtn').click();
    // Catalog rename keeps storage identity and moves bank+catalog together.
    const renamed = await page.evaluate(async bank => {
        const { writeBanks, readCatalog } = await import('/src/services/catalog.js');
        const data = window.__testDatabase[bank];
        await writeBanks({ [bank]: null, '檢驗醫學區段一｜新版 B10': data });
        return (await readCatalog())['檢驗醫學區段一｜新版 B10'].storageKey;
    }, bank);
    assert.equal(renamed, bank);
    assert.equal(await page.evaluate(async () => {
        const { markdown } = await import('/src/shared/content.js');
        const html = markdown('<img src="x" onerror="window.injected=true"><script>alert(1)</script>[unsafe](javascript:alert(1))');
        return /onerror|<script|javascript:/.test(html);
    }), false, 'imported content must not execute scripts');
    // An erratum updates the source bank and the personal snapshot without adding an attempt.
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('.unit-card').filter({ hasText: '檢驗醫學' }).click();
    await page.locator('.unit-card').first().click();
    await page.locator('#quizActionResumeBtn').click();
    await page.locator('#errata-btn').click();
    await page.locator('input[name="errataOption"][value="A"]').check();
    await page.locator('#errataSaveBtn').click();
    await page.waitForFunction(bank => window.__testDatabase[bank][0].answer === 'A' && window.__testDatabase.mistakes['test-user'][bank].old.answer === 'A', bank);
    assert.equal(await page.evaluate(bank => window.__testDatabase.mistakes['test-user'][bank].old.count, bank), 3);
    // Immediate UI feedback: user had selected B, answer changed to A -> now marked wrong immediately without reload.
    assert.equal(await page.locator('#correct').innerText(), '0');
    assert.equal(await page.locator('#wrong').innerText(), '1');
    assert.equal(await page.locator('.option-button[data-option="B"]').evaluate(el => el.classList.contains('incorrect')), true);
    assert.equal(await page.locator('.option-button[data-option="A"]').evaluate(el => el.classList.contains('correct')), true);
    // Changing the answer back to B (matching user's selection) immediately marks it correct without reload.
    await page.locator('#errata-btn').click();
    await page.locator('input[name="errataOption"][value="B"]').check();
    await page.locator('#errataSaveBtn').click();
    await page.waitForFunction(bank => window.__testDatabase[bank][0].answer === 'B', bank);
    assert.equal(await page.locator('#correct').innerText(), '1');
    assert.equal(await page.locator('#wrong').innerText(), '0');
    assert.equal(await page.locator('.option-button[data-option="B"]').evaluate(el => el.classList.contains('correct') && !el.classList.contains('incorrect')), true);
    assert.equal(await page.locator('.progress-dot').first().evaluate(el => el.classList.contains('correct') && !el.classList.contains('wrong')), true);
    await page.locator('.quiz-title').click();
    await page.getByRole('button', { name: '全部科目', exact: true }).click();
    await page.locator('.unit-card').filter({ hasText: '藥理' }).click();
    await page.locator('.unit-card').first().click();
    assert.equal(await page.locator('#quizActionResumeBtn').isVisible(), false);
    assert.ok((await page.locator('#quizActionRestartBtn').boundingBox()).height >= 48);
    await page.screenshot({ path: 'artifacts/qa/start-dialog-desktop.png', fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: 'artifacts/qa/start-dialog-mobile.png', fullPage: true });
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#quizActionModal').isVisible(), false);
    const sidebar = page.locator('#siteSidebar');
    assert.equal(await sidebar.isVisible(), false, 'sidebar must be invisible on mobile initially');
    await page.locator('#sidebarToggle').click();
    await sidebar.waitFor({ state: 'visible' });
    assert.equal(await sidebar.isVisible(), true, 'sidebar must expand when clicking toggle');
    assert.equal(await page.locator('#sidebarBackdrop').isVisible(), true, 'backdrop must be visible when expanded');
    const backdropBox = await page.locator('#sidebarBackdrop').boundingBox();
    await page.locator('#sidebarBackdrop').click({ position: { x: backdropBox.width - 12, y: 20 } });
    await sidebar.waitFor({ state: 'hidden' });
    await page.setViewportSize({ width: 1280, height: 900 });
    await sidebar.waitFor({ state: 'visible' });

    // Fresh wrong answer corrected via errata must immediately become correct and be removed from mistakes.
    await page.evaluate(b => { delete window.__testDatabase.mistakes['test-user'][b]; }, bank2);
    await page.locator('#homeMistakes').click();
    await page.locator('#closeMistakeViewBtn').click();
    await page.locator('.unit-card').first().click();
    await page.locator('#quizActionRestartBtn').click();
    await page.locator('.quiz-container').waitFor({ state: 'visible' });
    await page.locator('.option-button[data-option="C"]').click();
    await page.locator('#confirm-btn').click();
    assert.equal(await page.locator('#correct').innerText(), '0');
    assert.equal(await page.locator('#wrong').innerText(), '1');
    await page.waitForFunction(b => Object.keys(window.__testDatabase.mistakes?.['test-user']?.[b] || {}).length === 1, bank2);
    await page.locator('#errata-btn').click();
    await page.locator('input[name="errataOption"][value="A"]').uncheck();
    await page.locator('input[name="errataOption"][value="B"]').uncheck();
    await page.locator('input[name="errataOption"][value="C"]').check();
    await page.locator('#errataSaveBtn').click();
    await page.waitForFunction(b => Object.keys(window.__testDatabase.mistakes?.['test-user']?.[b] || {}).length === 0, bank2);
    assert.equal(await page.locator('#correct').innerText(), '1');
    assert.equal(await page.locator('#wrong').innerText(), '0');
    assert.equal(await page.locator('.option-button[data-option="C"]').evaluate(el => el.classList.contains('correct') && !el.classList.contains('incorrect')), true);
    assert.equal(await page.locator('.progress-dot').first().evaluate(el => el.classList.contains('correct') && !el.classList.contains('wrong')), true);
    await page.locator('.quiz-title').click();
    const home = page.locator('.start-screen');
    const resizer = page.locator('#sidebarResizer');
    await page.waitForFunction(() => !document.querySelector('.start-screen')?.classList.contains('sidebar-animating') && (document.querySelector('#sidebarResizer')?.getBoundingClientRect().width ?? 0) > 0);
    const resizerBox = await resizer.boundingBox();
    assert.ok(resizerBox && resizerBox.y <= 0, 'resizer must extend to the top of the viewport');
    const resizerCenterX = Math.round(resizerBox.x + resizerBox.width / 2);
    assert.equal(await page.evaluate(x => document.elementFromPoint(x, 20)?.id, resizerCenterX), 'sidebarResizer', 'resizer must be draggable at the top');
    await page.mouse.move(resizerCenterX, 20);
    await page.mouse.down();
    await page.mouse.move(280, 20);
    await page.mouse.up();
    assert.equal(await home.evaluate(el => getComputedStyle(el).getPropertyValue('--sidebar-width')), '280px', 'dragging from the top should resize sidebar');
    await page.locator('#sidebarToggle').click();
    assert.equal(await home.evaluate(el => el.classList.contains('sidebar-collapsed')), true, 'sidebar must collapse when clicking toggle');
    assert.equal(await home.evaluate(el => getComputedStyle(el).getPropertyValue('--sidebar-width')), '68px');
    await page.locator('.topbar-sidebar-header').click();
    assert.equal(await home.evaluate(el => el.classList.contains('sidebar-collapsed')), false, 'sidebar must expand when clicking collapsed header');
    assert.equal(await home.evaluate(el => getComputedStyle(el).getPropertyValue('--sidebar-width')), '280px');
    assert.deepEqual(errors, []);
    console.log('Browser checks passed: filters, hidden answers, reversible status, selection, mobile overflow, mobile drawer sidebar, desktop sidebar toggle and top resizer, mixed-bank practice, duplicate confirmation, progress isolation, resume, offline retry, mastery and catalog rename.');
} finally { await browser.close(); }
