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
    // E phonetic works only when E is valid
    assert.deepEqual(parseVoiceCommand('一', fiveOptCtx).actions, [{ type: 'option', option: 'E', mode: 'toggle' }]);
    assert.equal(parseVoiceCommand('一', singleCtx), null);
});

test('parses multi-choice clusters, connectors, and explicit deselect', () => {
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

test('parses True/False commands in English and Chinese', () => {
    for (const phrase of ['T', 't', 'true', 'True', '對', '正確', '是', 'tea', '踢']) {
        assert.deepEqual(parseVoiceCommand(phrase, tfCtx).actions, [{ type: 'option', option: 'T', mode: 'toggle' }], phrase);
    }
    for (const phrase of ['F', 'f', 'false', 'False', '錯', '錯誤', '否', '不對', 'ef', '艾夫']) {
        assert.deepEqual(parseVoiceCommand(phrase, tfCtx).actions, [{ type: 'option', option: 'F', mode: 'toggle' }], phrase);
    }
    assert.deepEqual(parseVoiceCommand('true confirm', tfCtx).actions, [
        { type: 'option', option: 'T', mode: 'toggle' },
        { type: 'confirm' }
    ]);
});

test('parses confirm and next commands respecting confirmation state', () => {
    for (const phrase of ['確認', '确认', 'confirm', 'Confirm', '確認答案', 'conform']) {
        assert.deepEqual(parseVoiceCommand(phrase, singleCtx).actions, [{ type: 'confirm' }], phrase);
        assert.equal(parseVoiceCommand(phrase, confirmedCtx), null, `${phrase} ignored once confirmed`);
    }
    for (const phrase of ['next', 'Next', 'next question', '下一題', '下一题', '下題', '下一個', 'nest']) {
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
