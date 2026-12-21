import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVoiceCommand, pickBestVoiceCommand, createVoiceQuizController } from '../src/shared/voice-quiz.js';

const singleCtx = { validOptions: ['A', 'B', 'C', 'D'], isMultiSelect: false, isTrueFalse: false, isConfirmed: false };
const fiveOptCtx = { validOptions: ['A', 'B', 'C', 'D', 'E'], isMultiSelect: true, isTrueFalse: false, isConfirmed: false };
const tfCtx = { validOptions: ['T', 'F'], isMultiSelect: false, isTrueFalse: true, isConfirmed: false };
const confirmedCtx = { validOptions: ['A', 'B', 'C', 'D'], isMultiSelect: false, isTrueFalse: false, isConfirmed: true };
const fillCtx = { validOptions: [], isFillBlank: true, isConfirmed: false };

test('parses single-choice option letters and Chinese/English phonetic equivalents', () => {
    assert.deepEqual(parseVoiceCommand('A', singleCtx).actions, [{ type: 'option', option: 'A', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('b', singleCtx).actions, [{ type: 'option', option: 'B', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('選 C', singleCtx).actions, [{ type: 'option', option: 'C', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('選項D', singleCtx).actions, [{ type: 'option', option: 'D', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('逼', singleCtx).actions, [{ type: 'option', option: 'B', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('西', singleCtx).actions, [{ type: 'option', option: 'C', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('欸', singleCtx).actions, [{ type: 'option', option: 'A', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('低', singleCtx).actions, [{ type: 'option', option: 'D', mode: 'toggle' }]);
    // "be" in 5-option quiz (with E) must map to single letter B, not B + E
    assert.deepEqual(parseVoiceCommand('be', fiveOptCtx).actions, [{ type: 'option', option: 'B', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('see', fiveOptCtx).actions, [{ type: 'option', option: 'C', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('dee', fiveOptCtx).actions, [{ type: 'option', option: 'D', mode: 'toggle' }]);
    // 1/2/3/4/5 (digits, Chinese numerals, and English number words) map to A/B/C/D/E
    assert.deepEqual(parseVoiceCommand('1', singleCtx).actions, [{ type: 'option', option: 'A', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('2', singleCtx).actions, [{ type: 'option', option: 'B', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('3', singleCtx).actions, [{ type: 'option', option: 'C', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('4', singleCtx).actions, [{ type: 'option', option: 'D', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('5', fiveOptCtx).actions, [{ type: 'option', option: 'E', mode: 'toggle' }]);
    assert.equal(parseVoiceCommand('5', singleCtx), null);
    assert.deepEqual(parseVoiceCommand('一', singleCtx).actions, [{ type: 'option', option: 'A', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('第二個', singleCtx).actions, [{ type: 'option', option: 'B', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('我覺得是 3', singleCtx).actions, [{ type: 'option', option: 'C', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('選四', singleCtx).actions, [{ type: 'option', option: 'D', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('伊', fiveOptCtx).actions, [{ type: 'option', option: 'E', mode: 'toggle' }]);
});

test('parses multi-choice clusters (letters and 1-4 digits), connectors, and explicit deselect', () => {
    assert.deepEqual(parseVoiceCommand('123', fiveOptCtx).actions, [
        { type: 'option', option: 'A', mode: 'toggle' },
        { type: 'option', option: 'B', mode: 'toggle' },
        { type: 'option', option: 'C', mode: 'toggle' }
    ]);
    assert.deepEqual(parseVoiceCommand('1 3 5', fiveOptCtx).actions, [
        { type: 'option', option: 'A', mode: 'toggle' },
        { type: 'option', option: 'C', mode: 'toggle' },
        { type: 'option', option: 'E', mode: 'toggle' }
    ]);
    assert.deepEqual(parseVoiceCommand('一二三', fiveOptCtx).actions, [
        { type: 'option', option: 'A', mode: 'toggle' },
        { type: 'option', option: 'B', mode: 'toggle' },
        { type: 'option', option: 'C', mode: 'toggle' }
    ]);
    assert.deepEqual(parseVoiceCommand('一跟三', fiveOptCtx).actions, [
        { type: 'option', option: 'A', mode: 'toggle' },
        { type: 'option', option: 'C', mode: 'toggle' }
    ]);
    assert.deepEqual(parseVoiceCommand('取消 1', fiveOptCtx).actions, [
        { type: 'option', option: 'A', mode: 'deselect' }
    ]);
    assert.deepEqual(parseVoiceCommand('把 2 取消掉', fiveOptCtx).actions, [
        { type: 'option', option: 'B', mode: 'deselect' }
    ]);
    assert.deepEqual(parseVoiceCommand('ABC', fiveOptCtx).actions, [
        { type: 'option', option: 'A', mode: 'toggle' },
        { type: 'option', option: 'B', mode: 'toggle' },
        { type: 'option', option: 'C', mode: 'toggle' }
    ]);
    assert.deepEqual(parseVoiceCommand('A B C', fiveOptCtx).actions, [
        { type: 'option', option: 'A', mode: 'toggle' },
        { type: 'option', option: 'B', mode: 'toggle' },
        { type: 'option', option: 'C', mode: 'toggle' }
    ]);
    assert.deepEqual(parseVoiceCommand('A跟C還有E', fiveOptCtx).actions, [
        { type: 'option', option: 'A', mode: 'toggle' },
        { type: 'option', option: 'C', mode: 'toggle' },
        { type: 'option', option: 'E', mode: 'toggle' }
    ]);
    assert.deepEqual(parseVoiceCommand('取消A', fiveOptCtx).actions, [
        { type: 'option', option: 'A', mode: 'deselect' }
    ]);
    assert.deepEqual(parseVoiceCommand('欸逼西', fiveOptCtx).actions, [
        { type: 'option', option: 'A', mode: 'toggle' },
        { type: 'option', option: 'B', mode: 'toggle' },
        { type: 'option', option: 'C', mode: 'toggle' }
    ]);
});

test('parses True/False commands in English and Chinese including 是非 and 對錯', () => {
    for (const phrase of ['T', 't', 'true', 'True', '對', '對的', '正確', '是', '是的', '這題是', '沒錯', 'tea', '踢']) {
        assert.deepEqual(parseVoiceCommand(phrase, tfCtx).actions, [{ type: 'option', option: 'T', mode: 'toggle' }], phrase);
    }
    for (const phrase of ['F', 'f', 'false', 'False', '非', '這題非', '錯', '錯的', '錯誤', '否', '不是', '不對', 'ef', '艾夫', '飛']) {
        assert.deepEqual(parseVoiceCommand(phrase, tfCtx).actions, [{ type: 'option', option: 'F', mode: 'toggle' }], phrase);
    }
    assert.deepEqual(parseVoiceCommand('true confirm', tfCtx).actions, [
        { type: 'option', option: 'T', mode: 'toggle' },
        { type: 'confirm' }
    ]);
    assert.deepEqual(parseVoiceCommand('是 確認', tfCtx).actions, [
        { type: 'option', option: 'T', mode: 'toggle' },
        { type: 'confirm' }
    ]);
});

test('parses confirm and fuzzy next commands (e.g. 下一集, 下一期, 下一起) respecting confirmation state', () => {
    for (const phrase of ['確認', '确认', '確定', '確任', 'confirm', 'Confirm', '確認答案', '對答案', 'conform']) {
        assert.deepEqual(parseVoiceCommand(phrase, singleCtx).actions, [{ type: 'confirm' }], phrase);
        assert.equal(parseVoiceCommand(phrase, confirmedCtx), null, `${phrase} ignored once confirmed`);
    }
    for (const phrase of ['next', 'Next', 'next question', '下一題', '下一题', '下一集', '下集', '下一期', '下一起', '下一級', '下一體', '下題', '下一個', '換題', '好下一集', 'nest', 'necks']) {
        assert.deepEqual(parseVoiceCommand(phrase, confirmedCtx).actions, [{ type: 'next' }], phrase);
        assert.equal(parseVoiceCommand(phrase, singleCtx), null, `${phrase} ignored before confirm`);
    }
    assert.deepEqual(parseVoiceCommand('A B 確認', fiveOptCtx).actions, [
        { type: 'option', option: 'A', mode: 'toggle' },
        { type: 'option', option: 'B', mode: 'toggle' },
        { type: 'confirm' }
    ]);
});

test('rejects noisy unrelated sentences and prioritizes exact alternatives over phonetics', () => {
    assert.equal(parseVoiceCommand('我們今天去吃東西吧', singleCtx), null);
    assert.equal(parseVoiceCommand('對', singleCtx), null); // "對" is not confirm on A-D questions

    const picked = pickBestVoiceCommand(['逼', 'B'], singleCtx);
    assert.equal(picked.quality, 'exact');
    assert.equal(picked.transcript, 'B');
    assert.deepEqual(picked.actions, [{ type: 'option', option: 'B', mode: 'toggle' }]);

    const dictated = pickBestVoiceCommand(['myocardial infarction'], fillCtx);
    assert.equal(dictated.quality, 'dictation');
    assert.deepEqual(dictated.actions, [{ type: 'dictate', text: 'myocardial infarction' }]);
    assert.deepEqual(pickBestVoiceCommand(['確認'], fillCtx).actions, [{ type: 'confirm' }]);
    assert.deepEqual(pickBestVoiceCommand(['清除'], fillCtx).actions, [{ type: 'clear' }]);
});

test('parses natural Taiwanese sentences like 我覺得是 B and 好下一題 while guarding against reading English stems', () => {
    assert.deepEqual(parseVoiceCommand('我覺得是 B', singleCtx).actions, [{ type: 'option', option: 'B', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('我覺得是B', singleCtx).actions, [{ type: 'option', option: 'B', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('這題應該選 C 吧', singleCtx).actions, [{ type: 'option', option: 'C', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('嗯好像是 B 確認', singleCtx).actions, [
        { type: 'option', option: 'B', mode: 'toggle' },
        { type: 'confirm' }
    ]);
    assert.deepEqual(parseVoiceCommand('我覺得是逼', singleCtx).actions, [{ type: 'option', option: 'B', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('這題應該選 A 跟 C 吧', fiveOptCtx).actions, [
        { type: 'option', option: 'A', mode: 'toggle' },
        { type: 'option', option: 'C', mode: 'toggle' }
    ]);
    assert.deepEqual(parseVoiceCommand('把 A 取消掉', fiveOptCtx).actions, [
        { type: 'option', option: 'A', mode: 'deselect' }
    ]);
    assert.deepEqual(parseVoiceCommand('好下一題', confirmedCtx).actions, [{ type: 'next' }]);
    assert.deepEqual(parseVoiceCommand('好，那下一題吧', confirmedCtx).actions, [{ type: 'next' }]);
    assert.deepEqual(parseVoiceCommand('懂了 OK next', confirmedCtx).actions, [{ type: 'next' }]);
    assert.deepEqual(parseVoiceCommand('好確認', singleCtx).actions, [{ type: 'confirm' }]);
    assert.deepEqual(parseVoiceCommand('我覺得這題是錯的', tfCtx).actions, [{ type: 'option', option: 'F', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('這題應該是對的', tfCtx).actions, [{ type: 'option', option: 'T', mode: 'toggle' }]);
    assert.deepEqual(parseVoiceCommand('我覺得是 true 確認', tfCtx).actions, [
        { type: 'option', option: 'T', mode: 'toggle' },
        { type: 'confirm' }
    ]);

    // Reading English medical stems aloud must not falsely trigger A/B/C/D options
    assert.equal(parseVoiceCommand('A 45-year-old man presents with fever', singleCtx), null);
    assert.equal(parseVoiceCommand('Vitamin B deficiency', singleCtx), null);
    assert.equal(parseVoiceCommand('Hepatitis C virus', singleCtx), null);
});

test('controller fast-triggers on stable exact interim without double-executing on final', async () => {
    const instances = [];
    class MockRecognition {
        constructor() {
            instances.push(this);
            this._results = [];
        }
        start() { this.onstart?.(); }
        stop() { this.onend?.(); }
        emit(alternatives, isFinal, idx = 0) {
            const res = alternatives.map(transcript => ({ transcript }));
            res.isFinal = isFinal;
            this._results[idx] = res;
            this.onresult?.({ resultIndex: idx, results: this._results });
        }
    }

    const received = [];
    let ctx = singleCtx;
    const ctrl = createVoiceQuizController({
        win: { SpeechRecognition: MockRecognition },
        getContext: () => ctx,
        onActions: (actions) => received.push(actions),
        interimDebounceMs: 40,
        multiSelectDebounceMs: 60
    });

    ctrl.start();
    // Interim fires first and stabilizes -> triggers immediately
    instances[0].emit(['我覺得是 B'], false, 0);
    await new Promise(r => setTimeout(r, 70));
    assert.deepEqual(received, [[{ type: 'option', option: 'B', mode: 'toggle' }]]);

    // When Chrome later finalizes the exact same transcript, must NOT double-trigger
    instances[0].emit(['我覺得是 B'], true, 0);
    assert.equal(received.length, 1);

    // If user adds "確認" before finalize on a new utterance, only suffix executes on final
    instances[0].emit(['我覺得是 C'], false, 1);
    await new Promise(r => setTimeout(r, 70));
    assert.equal(received.length, 2);
    instances[0].emit(['我覺得是 C 確認'], true, 1);
    assert.equal(received.length, 3);
    assert.deepEqual(received[2], [{ type: 'confirm' }]);

    ctrl.stop('user');
});

test('controller manages continuous SpeechRecognition lifecycle, restarts on silence, and stops cleanly', async () => {
    const instances = [];
    class MockRecognition {
        constructor() {
            instances.push(this);
            this.started = false;
            this.stopped = false;
        }
        start() { this.started = true; this.onstart?.(); }
        stop() { this.stopped = true; this.onend?.(); }
        emitFinal(alternatives) {
            const res = alternatives.map(transcript => ({ transcript }));
            res.isFinal = true;
            this.onresult?.({ resultIndex: 0, results: [res] });
        }
    }

    const received = [];
    const states = [];
    let ctx = singleCtx;
    const ctrl = createVoiceQuizController({
        win: { SpeechRecognition: MockRecognition },
        getContext: () => ctx,
        onActions: (actions) => received.push(actions),
        onStateChange: (s) => states.push(s)
    });

    assert.equal(ctrl.toggle(), true);
    assert.equal(ctrl.isActive(), true);
    assert.equal(instances.length, 1);

    instances[0].emitFinal(['欸', 'A']);
    assert.deepEqual(received[0], [{ type: 'option', option: 'A', mode: 'toggle' }]);

    // Simulate browser auto-end due to silence; controller restarts automatically while active
    instances[0].onend();
    await new Promise(r => setTimeout(r, 200));
    assert.equal(instances.length, 2);
    assert.equal(ctrl.isActive(), true);

    ctrl.stop('user');
    assert.equal(ctrl.isActive(), false);
    assert.equal(states.at(-1).active, false);
});
