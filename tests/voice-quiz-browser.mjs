import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const fixture = await readFile(new URL('./fixtures/firebase.js', import.meta.url), 'utf8');
const bank = '病理｜語音測試';
const questions = [
    {
        questionId: 'vq1',
        revision: 1,
        question: '單選測試題',
        options: { A: '選項甲', B: '選項乙', C: '選項丙', D: '選項丁' },
        answer: 'B',
        explanation: '單選詳解'
    },
    {
        questionId: 'vq2',
        revision: 1,
        question: '多選測試題',
        options: { A: '多選甲', B: '多選乙', C: '多選丙', D: '多選丁' },
        answer: ['B', 'C'],
        explanation: '多選詳解'
    },
    {
        questionId: 'vq3',
        revision: 1,
        question: '是非測試題',
        options: { T: 'True', F: 'False' },
        answer: 'T',
        explanation: '是非詳解'
    }
];

await context.addInitScript(({ bank, questions }) => {
    window.__testDatabase = {
        [bank]: questions,
        quizCatalog: { [bank]: { count: questions.length } }
    };
    window.__mockVoiceResults = [];
    window.__mockRecognition = null;
    class MockSpeechRecognition {
        constructor() {
            this.continuous = false;
            this.interimResults = false;
            this.maxAlternatives = 1;
            this.lang = '';
            this._results = [];
            window.__mockRecognition = this;
        }
        start() {
            this._active = true;
            this.onstart?.();
        }
        stop() {
            this._active = false;
            this.onend?.();
        }
        _emit(alternatives, isFinal = true) {
            const entry = alternatives.map(transcript => ({ transcript }));
            entry.isFinal = isFinal;
            const idx = this._results.length;
            this._results.push(entry);
            this.onresult?.({ resultIndex: idx, results: this._results });
        }
    }
    window.SpeechRecognition = MockSpeechRecognition;
}, { bank, questions });

await context.route('**/src/services/firebase.js', route => route.fulfill({ contentType: 'text/javascript', body: fixture }));
await context.route(/firebasedatabase|firebaseio|googleapis.com\/identity|gstatic.com\/firebasejs/, route => route.abort());

const page = await context.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));

async function speak(alternatives, isFinal = true) {
    await page.evaluate(({ alternatives, isFinal }) => {
        window.__mockRecognition._emit(alternatives, isFinal);
    }, { alternatives, isFinal });
}

try {
    await page.goto(process.env.TEST_BASE_URL || 'http://127.0.0.1:4173', { waitUntil: 'networkidle' });
    await page.locator('.bank-folder').filter({ hasText: '病理' }).click();
    await page.locator('.bank-card .bank-open').click();
    await page.locator('.quiz-order-btn[data-order="sequential"]').click();
    await page.locator('#quizActionRestartBtn').click();

    await page.locator('.quiz-container').waitFor({ state: 'visible' });

    const voiceBtn = page.locator('#voiceQuizBtn');
    const starBtn = page.locator('#starQuestion');
    const statusBar = page.locator('#voiceQuizStatus');
    await voiceBtn.waitFor({ state: 'visible' });

    // Mic button sits directly to the left of starQuestion
    const voiceBox = await voiceBtn.boundingBox();
    const starBox = await starBtn.boundingBox();
    assert.ok(voiceBox && starBox);
    assert.ok(voiceBox.x + voiceBox.width <= starBox.x, 'Mic button must sit on the left of starQuestion');
    assert.equal(await voiceBtn.getAttribute('aria-pressed'), 'false');
    assert.equal(await statusBar.isHidden(), true);

    // Enable voice mode
    await voiceBtn.click();
    assert.equal(await voiceBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(await statusBar.isVisible(), true);

    // Q1: Single choice - say natural sentence "我覺得是 B", then "好確認", then "好下一題"
    await speak(['A']);
    assert.equal(await page.locator('.option-button[data-option="A"]').evaluate(el => el.classList.contains('selected')), true);
    await speak(['我覺得是 B']);
    assert.equal(await page.locator('.option-button[data-option="B"]').evaluate(el => el.classList.contains('selected')), true);
    assert.equal(await page.locator('.option-button[data-option="A"]').evaluate(el => el.classList.contains('selected')), false);
    await speak(['好確認']);
    await page.locator('#explanation').waitFor({ state: 'visible' });
    await speak(['好下一題']);
    await page.locator('#question').filter({ hasText: '多選測試題' }).waitFor();

    // Q2: Multi-choice - say ABC -> selects A, B, C; say A again -> deselects A leaving B, C; say 確認 -> checks; say 下一題 -> Q3
    await speak(['ABC']);
    for (const opt of ['A', 'B', 'C']) {
        assert.equal(await page.locator(`.option-button[data-option="${opt}"]`).evaluate(el => el.classList.contains('selected')), true);
    }
    await speak(['A']);
    assert.equal(await page.locator('.option-button[data-option="A"]').evaluate(el => el.classList.contains('selected')), false);
    assert.equal(await page.locator('.option-button[data-option="B"]').evaluate(el => el.classList.contains('selected')), true);
    assert.equal(await page.locator('.option-button[data-option="C"]').evaluate(el => el.classList.contains('selected')), true);
    await speak(['確認']);
    await page.locator('#explanation').waitFor({ state: 'visible' });
    await speak(['下一題']);
    await page.locator('#question').filter({ hasText: '是非測試題' }).waitFor();

    // Q3: True/False - say false -> selects F; say true -> selects T; say F -> selects F; say T -> selects T; confirm -> next -> end screen stops voice
    await speak(['false']);
    assert.equal(await page.locator('.option-button[data-option="F"]').evaluate(el => el.classList.contains('selected')), true);
    await speak(['true']);
    assert.equal(await page.locator('.option-button[data-option="T"]').evaluate(el => el.classList.contains('selected')), true);
    await speak(['F']);
    assert.equal(await page.locator('.option-button[data-option="F"]').evaluate(el => el.classList.contains('selected')), true);
    await speak(['T']);
    assert.equal(await page.locator('.option-button[data-option="T"]').evaluate(el => el.classList.contains('selected')), true);
    await speak(['確認']);
    await page.locator('#explanation').waitFor({ state: 'visible' });
    await speak(['next']);
    await page.locator('.end-screen-overlay').waitFor({ state: 'visible' });
    assert.equal(await voiceBtn.getAttribute('aria-pressed'), 'false', 'Voice mode stops automatically on quiz completion');

    assert.deepEqual(errors, []);
    console.log('Voice quiz browser test passed.');
} finally {
    await browser.close();
}
