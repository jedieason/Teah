import { chromium } from 'playwright';
import { readFile, mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const fixture = await readFile('tests/fixtures/firebase.js', 'utf8');
const bank = '藥理｜測試';
const questions = [1, 2].map(n => ({
    questionId: `q${n}`,
    revision: 1,
    question: `測試題 ${n}`,
    options: { A: '甲', B: '乙' },
    answer: 'B',
    explanation: '測試詳解',
    taxonomy: { subject: '藥理', topic: '受體' }
}));

await context.addInitScript(({ bank, questions }) => {
    window.__testDatabase = JSON.parse(sessionStorage.getItem('test-db') || 'null') || {
        [bank]: questions,
        quizCatalog: { [bank]: { count: 2 } }
    };
    window.__failWrites = sessionStorage.getItem('fail') === '1';
}, { bank, questions });

await context.route('**/src/services/firebase.js', r => r.fulfill({ contentType: 'text/javascript', body: fixture }));
await context.route(/firebasedatabase|firebaseio|gstatic.com\/firebasejs|generativelanguage/, r => r.abort());

const page = await context.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', message => {
    if (message.type() === 'error' && /Shader Error|WebGLProgram/.test(message.text())) errors.push(message.text());
});
page.on('dialog', d => d.accept());

try {
    await page.goto('http://127.0.0.1:4173', { waitUntil: 'networkidle' });

    // 1. Verify "自訂測驗" is completely removed from navigation
    assert.equal(await page.locator('.library-shortcuts button').filter({ hasText: '自訂測驗' }).count(), 0);
    assert.equal(await page.locator('#homeLearning').count(), 1);

    // 2. Start quiz from library to produce attempts
    const folder = page.locator('.bank-folder').filter({ hasText: '藥理' });
    await folder.click();
    await page.locator('.bank-card .bank-open').click();
    await page.locator('#quizActionRestartBtn').click();

    // Answer Q1: option A (wrong)
    await page.locator('[data-option="A"]').click();
    await page.locator('#confirm-btn').click();
    assert.equal(await page.locator('#explanation-text').isVisible(), true);
    await page.locator('#next-btn').click();

    // Answer Q2: option B (correct)
    await page.locator('[data-option="B"]').click();
    await page.locator('#confirm-btn').click();
    await page.locator('#next-btn').click();

    // Verify 2 attempts recorded
    await page.waitForFunction(() => Object.keys(window.__testDatabase.learning?.['test-user']?.attempts || {}).length === 2);
    assert.equal(await page.evaluate(() => Object.values(window.__testDatabase.learning['test-user'].attempts).filter(e => e.isCorrect).length), 1);

    // Save state and reload
    await page.evaluate(() => sessionStorage.setItem('test-db', JSON.stringify(window.__testDatabase)));
    await page.reload({ waitUntil: 'networkidle' });

    // A model or shader failure must not silently pass as a device without WebGL.
    const supports3D = await page.evaluate(() => {
        const context = document.createElement('canvas').getContext('webgl2', { antialias: true, powerPreference: 'low-power' });
        context?.getExtension('WEBGL_lose_context')?.loseContext();
        return !!context;
    });

    // 3. Navigate to "學習總覽" page
    if (await page.locator('#sidebarToggle').getAttribute('aria-expanded') === 'false') {
        await page.locator('#sidebarToggle').click();
    }
    await page.getByRole('button', { name: '學習總覽', exact: true }).click();

    // Verify it is a proper page (<main id="learningPage">) and not a floating modal dialog
    await page.locator('#learningPage').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#learningPage').isVisible(), true);
    assert.equal(await page.locator('dialog.learning-dialog[open]').count(), 0);
    assert.equal(await page.locator('.home-content').isVisible(), false);
    assert.equal(await page.locator('#homeLearning').getAttribute('aria-current'), 'page');

    // Both answers supply the village, regardless of accuracy. Viewing history never writes attempts.
    const village = page.locator('#learningPage .village');
    assert.equal(await page.locator('.top-nav-tabs').isVisible(), false);
    await page.setViewportSize({ width: 1820, height: 930 });
    const bounds = await village.evaluate(el => {
        const { x, y, right } = el.getBoundingClientRect();
        return [x - document.querySelector('#siteSidebar').getBoundingClientRect().right, y, document.documentElement.clientWidth - right];
    });
    assert.deepEqual(bounds, [0, 0, 0]);
    await page.setViewportSize({ width: 390, height: 844 });
    const resource = id => village.locator(`[data-act="${id}"] strong`).textContent();
    assert.equal(await resource('food'), '32');
    assert.equal(await resource('book'), '2');
    assert.equal(await resource('people'), '6');
    assert.match(await village.locator('.overview').textContent(), /50%/);
    assert.equal(await village.locator('.bar').count(), 30);
    assert.equal(await village.getByRole('button', { name: '村民視角' }).count(), 0);
    await village.locator('canvas[data-ready], .flat-map').first().waitFor();
    assert.equal(await village.locator('.village-tools').getByText('+1 題').count(), 0);
    assert.equal(await village.locator('h2').textContent(), '沙丘營地');
    // Override location only in the test browser. Solar changes must not affect the ledger.
    await village.getByRole('button', { name: '日照資訊' }).click();
    const sun = village.locator('[data-solar]');
    const defaultLocation = (await sun.textContent()).split(' · ')[0];
    assert.match(await sun.textContent(), /白天|黎明|黃昏|夜晚/);
    await context.setGeolocation({ latitude: 25, longitude: 121.5 });
    await context.grantPermissions(['geolocation']);
    await village.getByRole('button', { name: '使用目前位置' }).click();
    await village.getByRole('button', { name: '使用預設日照' }).waitFor();
    assert.match(await sun.textContent(), /^目前位置/);
    await village.getByRole('button', { name: '使用預設日照' }).click();
    assert.equal((await sun.textContent()).split(' · ')[0], defaultLocation);
    await village.getByRole('button', { name: '關閉', exact: true }).click();
    assert.equal(await resource('food'), '32');
    if (supports3D) {
        const canvas = village.locator('canvas[data-ready]');
        assert.equal(await canvas.count(), 1);
        const enter = village.getByRole('button', { name: '進入村莊' });
        const first = village.getByRole('button', { name: '切換第一人稱' });
        const third = village.getByRole('button', { name: '切換第三人稱' });
        await enter.click();
        assert.equal(await canvas.evaluate(el => el === document.activeElement), true);
        assert.equal(await first.isVisible(), true);
        // A narrow desktop window is still a keyboard and mouse device.
        assert.equal(await village.locator('[data-stick]').isVisible(), false);
        assert.equal(await village.locator('[data-jump]').isVisible(), false);
        assert.equal(await village.locator('.ledger').isVisible(), false);
        assert.deepEqual(await canvas.boundingBox(), { x: 0, y: 0, width: 390, height: 844 });
        await page.mouse.move(185, 414);
        await page.mouse.move(222, 465);
        await page.keyboard.down('w');
        await page.keyboard.press('Space');
        await page.keyboard.press('v');
        await page.keyboard.up('w');
        assert.equal(await third.isVisible(), true);
        await page.mouse.click(185, 400);
        await third.click();
        assert.equal(await first.isVisible(), true);
        await village.getByRole('button', { name: '回到廣場' }).click();
        await first.click();
        await page.keyboard.press('Escape');
        assert.equal(await enter.isVisible(), true);
        await page.setViewportSize({ width: 390, height: 620 });
        const scrollBeforeWalk = await page.evaluate(() => {
            window.scrollTo(0, 90);
            return window.scrollY;
        });
        assert.ok(scrollBeforeWalk > 0);
        await enter.click();
        assert.equal(await first.isVisible(), true);
        await page.mouse.click(180, 395);
        await village.getByRole('button', { name: '領地俯瞰' }).click();
        assert.equal(await village.locator('.ledger').isVisible(), true);
        await page.waitForFunction(() => !document.pointerLockElement && !document.fullscreenElement);
        await page.waitForFunction(y => window.scrollY === y, scrollBeforeWalk);
        const touch = await context.newCDPSession(page);
        await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 3 });
        const target = await enter.boundingBox();
        const point = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await village.locator('[data-stick]').waitFor({ timeout: 4000 });
        assert.equal(await village.locator('[data-stick]').isVisible(), true);
        assert.equal(await village.locator('[data-jump]').isVisible(), true);
        await page.keyboard.press('Escape');
        await touch.send('Emulation.setTouchEmulationEnabled', { enabled: false });
        await touch.detach();
        await page.setViewportSize({ width: 390, height: 844 });
        assert.equal(await resource('food'), '32');
        assert.equal(await resource('people'), '6');
        await village.getByRole('button', { name: '拉近' }).click();
        await village.getByRole('button', { name: '重設視角' }).click();
    } else {
        assert.equal(await village.locator('.flat-map').count(), 1);
        assert.equal(await village.getByRole('button', { name: '進入村莊' }).count(), 0);
    }
    await village.locator('select').selectOption('7');
    assert.equal(await village.locator('.bar').count(), 7);
    await village.locator('.bar').first().click();
    assert.equal(await resource('book'), '0');
    await village.getByRole('button', { name: '回到今天' }).click();
    assert.equal(await resource('book'), '2');
    await village.getByRole('button', { name: '科目表現' }).click();
    await village.locator('.by-sub').filter({ hasText: '藥理' }).click();
    await village.getByRole('button', { name: '測驗紀錄' }).click();
    assert.match(await village.locator('.session').first().textContent(), /1 \/ 2 答對/);
    await village.getByRole('button', { name: '每日作答' }).click();
    await village.getByRole('button', { name: '村莊回放' }).click();
    await village.getByRole('button', { name: '暫停回放' }).click();
    await village.getByRole('button', { name: '回到今天' }).click();
    assert.equal(await page.evaluate(() => Object.keys(window.__testDatabase.learning['test-user'].attempts).length), 2);

    await mkdir('artifacts/qa', { recursive: true });
    await page.screenshot({ path: 'artifacts/qa/learning-mobile.png', fullPage: true });

    // Verify "返回題庫" navigation works
    await page.locator('#learningPage').getByRole('button', { name: '返回題庫', exact: true }).click();
    assert.equal(await page.locator('#learningPage').isVisible(), false);
    assert.equal(await village.count(), 0);
    assert.equal(await page.locator('.top-nav-tabs').isVisible(), true);
    assert.equal(await page.locator('.home-content').isVisible(), true);
    assert.equal(await page.locator('#homeLibrary').getAttribute('aria-current'), 'page');

    // 4. Privacy menu check
    if (await page.locator('#sidebarToggle').getAttribute('aria-expanded') === 'false') {
        await page.locator('#sidebarToggle').click();
    }
    await page.locator('#controlsMenuBtn').click();
    await page.locator('#menuPrivacy').dispatchEvent('click');
    assert.equal(await page.locator('dialog.learning-dialog[open] .panel-badge', { hasText: '分析已啟用' }).isVisible(), true);
    assert.ok((await page.locator('dialog.learning-dialog[open] .panel-body').textContent()).includes('使用量分析預設啟用'));
    await page.getByRole('button', { name: '關閉', exact: true }).click();

    // 5. Durable retry survives destruction of the page and is idempotent.
    await page.evaluate(async () => {
        sessionStorage.setItem('fail', '1');
        window.__failWrites = true;
        const { recordLearning } = await import('/src/services/learning.js');
        await recordLearning({
            event: {
                eventId: 'offline-event',
                questionId: 'q1',
                questionRevision: 1,
                sessionId: 'offline',
                selectedAnswer: 'A',
                isCorrect: false,
                responseTimeMs: 2000,
                mode: 'study',
                submittedAt: Date.now(),
                sourcePath: '藥理｜測試',
                taxonomy: {}
            },
            snapshot: { question: '測試題 1' },
            quizKey: '藥理｜測試',
            recordPath: 'q1'
        });
    });
    await page.getByText('資料已保存在此裝置，尚未同步', { exact: false }).waitFor();
    await page.reload({ waitUntil: 'networkidle' });
    assert.equal(await page.evaluate(async () => (await (await import('/src/services/outbox.js')).storage('outbox', 'getAll')).filter(i => i.kind === 'attempt').length), 1);
    await page.evaluate(() => {
        sessionStorage.removeItem('fail');
        window.__failWrites = false;
        window.dispatchEvent(new Event('online'));
    });
    await page.waitForFunction(() => !!window.__testDatabase.learning?.['test-user']?.attempts?.['offline-event']);
    await page.evaluate(async () => (await import('/src/services/outbox.js')).flushOutbox());
    assert.equal(await page.evaluate(() => Object.keys(window.__testDatabase.learning['test-user'].attempts).length), 3);

    // Only subject statistics should skip archived sources. Include answers
    // captured before a bank was archived, and an active bank in the same subject.
    await page.evaluate(() => {
        const db = window.__testDatabase;
        db.quizCatalog['_Archive_舊題庫'] = { count: 2, storageKey: '舊代碼' };
        const sample = { submittedAt: Date.now() - 3000, taxonomy: { subject: '藥理' }, sessionId: 'mixed' };
        db.learning['test-user'].attempts = {
            a: { ...sample, sourcePath: '藥理｜測試', isCorrect: true },
            b: { ...sample, sourcePath: '舊題庫', isCorrect: false },
            c: { ...sample, sourcePath: '舊代碼', isCorrect: false },
            d: { ...sample, sourcePath: '_Archive_測驗', taxonomy: { subject: '典藏科目' }, isCorrect: false }
        };
        sessionStorage.setItem('test-db', JSON.stringify(db));
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('#homeLearning').evaluate(b => b.click());
    await village.locator('.overview').waitFor();
    assert.equal(await resource('book'), '4');
    assert.equal(await resource('food'), '34');
    await village.getByRole('button', { name: '科目表現' }).click();
    assert.equal(await village.locator('.by-sub').count(), 1);
    assert.match(await village.locator('.by-sub').textContent(), /藥理\s+1 次.*100%/s);
    assert.match(await village.locator('.overview').textContent(), /作答 1次/);
    await village.locator('.by-sub').click();
    assert.match(await village.locator('.overview').textContent(), /作答 1次/);
    await village.getByRole('button', { name: '測驗紀錄' }).click();
    assert.match(await village.locator('.session').textContent(), /1 \/ 4 答對/);
    await village.getByRole('button', { name: '每日作答' }).click();
    assert.match(await village.locator('.overview').textContent(), /作答 4次/);
    assert.deepEqual(errors, []);
    console.log('Learning browser passed: removed custom quiz, proper learning page, metrics, return to library, durable retry.');
} finally {
    await browser.close();
}
