import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const fixture = await readFile(new URL('./fixtures/firebase.js', import.meta.url), 'utf8');
const bank = '藥理｜寬度測試';
const questions = [
    {
        questionId: 'qw1',
        revision: 1,
        question: '測試題幹文字是否隨容器寬度切換',
        options: { A: '選項甲', B: '選項乙' },
        answer: 'A',
        explanation: '測試詳解'
    }
];

await context.addInitScript(({ bank, questions }) => {
    window.__testDatabase = {
        [bank]: questions,
        quizCatalog: { [bank]: { count: 1 } }
    };
}, { bank, questions });

await context.route('**/src/services/firebase.js', route => route.fulfill({ contentType: 'text/javascript', body: fixture }));
await context.route(/firebasedatabase|firebaseio|googleapis.com\/identity|gstatic.com\/firebasejs/, route => route.abort());

const page = await context.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));

try {
    await page.goto('http://127.0.0.1:4173', { waitUntil: 'networkidle' });
    await page.locator('.bank-folder').filter({ hasText: '藥理' }).click();
    await page.locator('.bank-card .bank-open').click();
    await page.locator('#quizActionRestartBtn').click();

    await page.locator('.quiz-container').waitFor({ state: 'visible' });

    const toggleBtn = page.locator('#toggleQuizWidth');
    const starBtn = page.locator('#starQuestion');
    await toggleBtn.waitFor({ state: 'visible' });

    const toggleBox = await toggleBtn.boundingBox();
    const starBox = await starBtn.boundingBox();
    assert.ok(toggleBox && starBox);
    assert.equal(Math.round(toggleBox.width), 24);
    assert.equal(Math.round(toggleBox.height), 24);
    assert.ok(toggleBox.x + toggleBox.width <= starBox.x, 'Width toggle must sit on the left of starQuestion');

    const defaultBox = await page.locator('.quiz-container').boundingBox();
    assert.ok(Math.abs(defaultBox.width - 1280 * 0.75) < 2, `Expected ~960px default width, got ${defaultBox.width}`);
    assert.equal(await toggleBtn.getAttribute('aria-pressed'), 'false');
    assert.equal(await toggleBtn.locator('svg').count(), 1);
    const expandPath = await toggleBtn.locator('svg path').getAttribute('d');

    await toggleBtn.click();
    const wideBox = await page.locator('.quiz-container').boundingBox();
    assert.ok(Math.abs(wideBox.width - 1280 * 0.95) < 2, `Expected ~1216px wide width, got ${wideBox.width}`);
    assert.equal(await toggleBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(await toggleBtn.locator('svg').count(), 1);
    const collapsePath = await toggleBtn.locator('svg path').getAttribute('d');
    assert.notEqual(collapsePath, expandPath);
    assert.equal(await page.evaluate(() => localStorage.getItem('teah-quiz-wide')), 'true');

    // Persists across reload and remains visible even when exam-active is set
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('.bank-folder').filter({ hasText: '藥理' }).click();
    await page.locator('.bank-card .bank-open').click();
    await page.locator('#quizActionRestartBtn').click();
    await page.locator('.quiz-container').waitFor({ state: 'visible' });
    await page.evaluate(() => document.body.classList.add('exam-active'));
    assert.equal(await page.locator('#toggleQuizWidth').isVisible(), true);
    assert.equal(await page.locator('#toggleQuizWidth').getAttribute('aria-pressed'), 'true');
    const persistedBox = await page.locator('.quiz-container').boundingBox();
    assert.ok(Math.abs(persistedBox.width - 1280 * 0.95) < 2);

    // Toggle back to standard 75% width
    await page.locator('#toggleQuizWidth').click();
    const restoredBox = await page.locator('.quiz-container').boundingBox();
    assert.ok(Math.abs(restoredBox.width - 1280 * 0.75) < 2);
    assert.equal(await page.locator('#toggleQuizWidth').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.evaluate(() => localStorage.getItem('teah-quiz-wide')), 'false');

    // Hidden on mobile viewport while container stays at 95%
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.locator('#toggleQuizWidth').isVisible(), false);
    const mobileBox = await page.locator('.quiz-container').boundingBox();
    assert.ok(Math.abs(mobileBox.width - 390 * 0.95) < 2, `Expected ~370.5px mobile width, got ${mobileBox.width}`);

    assert.deepEqual(errors, []);
    console.log('Quiz width toggle browser test passed.');
} finally {
    await browser.close();
}
