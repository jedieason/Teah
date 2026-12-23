import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gradeEquivalence, criticalConflict } from '../src/features/flashcard/equivalence.js';
import { gradingLevel, gradingOptions, isSmartGrading, GRADING_LEVELS } from '../src/features/flashcard/grading-options.js';
import { createSession, prepareDeck, submitAnswer, overrideCorrect, hydrateSession } from '../src/features/flashcard/model.js';
import { nliScores } from '../src/features/flashcard/equivalence-worker.js';
import { conceptIndex, compareConcepts } from '../src/features/flashcard/terminology.js';

const scores = (entailment, contradiction = .001) => ({ forward: { entailment, contradiction }, backward: { entailment, contradiction } });
const grade = (expected, response, grading = 'smart', infer = async () => scores(.99), extra = {}) => gradeEquivalence({ expected, response, grading, ...extra }, infer, async () => null);

test('two-state smart grading migrates legacy settings and removes the Gemini switch', () => {
    assert.equal(GRADING_LEVELS.length, 2);
    assert.equal(gradingLevel('strict'), 'exact');
    assert.equal(gradingLevel('exact'), 'exact');
    assert.equal(gradingLevel('off'), 'exact');
    assert.equal(gradingLevel(false), 'exact');
    assert.equal(gradingLevel('moderate'), 'smart');
    assert.equal(gradingLevel('auto'), 'smart');
    assert.equal(gradingLevel('relaxed'), 'smart');
    assert.equal(gradingLevel('standard'), 'smart');
    assert.equal(gradingLevel('rigorous'), 'smart');
    assert.equal(gradingLevel('smart'), 'smart');
    assert.equal(isSmartGrading('smart'), true);
    assert.equal(isSmartGrading('exact'), false);
    assert.deepEqual(gradingOptions({ grading: 'relaxed', useGemini: true }), { grading: 'smart' });
    const d = prepareDeck({ title: 'Test', cards: [{ term: 'car', definition: 'vehicle' }] });
    const s = createSession(d, {}, { grading: 'strict', useGemini: true });
    assert.equal(s.options.grading, 'exact'); assert.equal('useGemini' in s.options, false);
    assert.equal(hydrateSession({ ...s, options: { ...s.options, grading: 'auto', useGemini: true } }).options.grading, 'smart');
});

test('smart off (exact) ignores formatting, case, spaces and non-conflicting parentheticals without invoking a model', async () => {
    const never = () => { throw new Error('Exact must not run inference'); };
    assert.equal((await grade('**Myocardial Infarction**', 'ＭＹＯＣＡＲＤＩＡＬinfARction!', 'exact', never)).correct, true);
    assert.equal((await grade('Cholangiocarcinoma (small duct type) - Liver', 'cholangiocarcinoma - liver', 'exact', never)).correct, true);
    assert.equal((await grade('Cholangiocarcinoma (small duct type) - Liver', 'cholangiocarcinoma - liver', 'smart', never)).correct, true);
    assert.equal((await grade('Intradermal (melanocytic) nevus', 'Intradermal nevus', 'exact', never)).correct, true);
    assert.equal((await grade('皮內痣（黑色素細胞痣）', '皮內痣', 'exact', never)).correct, true);
    assert.equal((await grade('皮內痣（黑色素細胞痣）', '皮內痣。', 'exact', never)).correct, true);
    assert.equal((await grade('皮內痣（黑色素細胞痣）', '皮內痣黑色素細胞痣', 'exact', never)).correct, true);
    assert.equal((await grade('Type 1: Diabetes', 'Type 1 Diabetes', 'exact', never)).correct, true);
    assert.equal((await grade('Type 1 - Diabetes', 'Type 1 Diabetes', 'exact', never)).correct, true);
    assert.equal((await grade('急性/慢性', '急性 慢性', 'exact', never)).correct, true);
    assert.equal((await grade('阿茲海默・帕金森', '阿茲海默 帕金森', 'exact', never)).correct, true);
    assert.equal((await grade('car', 'automobile', 'exact', never)).correct, false);
    assert.equal((await grade('car', 'automobile', 'exact', never, { aliases: ['automobile'] })).correct, true);
    assert.equal((await grade('anything', '', 'smart', never)).reason, 'empty');
});

test('critical conflicts cannot be accepted even by a very confident model', async () => {
    const pairs = [['5 mg', '50 mg'], ['5 mg', '5 g'], ['.5 mg', '5 mg'], ['5 mg, 50 g', '50 mg, 5 g'], ['pH > 6.5', 'pH < 6.5'], ['32:1', '32/1'], ['CD4+', 'CD4-'], ['Na+', 'K+'], ['Na+ K-', 'Na- K+'], ['2*x*3', '2x3'], ['x^2', 'x2'], ['IgG', 'IgM'], ['T1', 'T2'], ['hyperkalemia', 'hypokalemia'], ['hypertrophy', 'hyperplasia'], ['ileum', 'ilium'], ['agonist', 'antagonist'], ['acute inflammation', 'chronic inflammation'], ['benign tumor', 'malignant tumor'], ['activation', 'no activation'], ['陽性', '陰性'], ['血鉀升高', '血鉀降低']];
    for (const [reference, response] of pairs) {
        assert.ok(criticalConflict(reference, response), `${reference} / ${response}`);
        for (const level of GRADING_LEVELS.map(([level]) => level)) {
            let called = false;
            const result = await grade(reference, response, level, () => { called = true; return scores(.999); });
            assert.equal(result.correct, false); assert.equal(called, false);
        }
    }
});

test('cancellation also interrupts terminology loading before starting the model', async () => {
    const controller = new AbortController(); let called = false;
    const pending = gradeEquivalence({ expected: 'infarction', response: 'infarct', signal: controller.signal }, () => { called = true; return scores(.99); }, () => new Promise(() => {}));
    controller.abort();
    assert.equal((await pending).reason, 'cancelled'); assert.equal(called, false);
});

test('aliases are evaluated independently and contradictions stay in the full response', async () => {
    assert.equal((await grade('positive', 'negative', 'standard', undefined, { aliases: ['negative'] })).correct, true);
    assert.equal((await grade('activation', 'activation (not)', 'relaxed')).correct, false);
    assert.equal((await grade('diabetes (type 1)', 'diabetes', 'relaxed')).correct, false);
    assert.equal((await grade('Non-Hodgkin lymphoma', 'non Hodgkin lymphoma', 'exact')).correct, true);
});

test('official MeSH concepts accept synonyms while distinguishing related concepts and ambiguous names', async () => {
    const data = JSON.parse(readFileSync(new URL('../src/features/flashcard/data/mesh-concepts.json', import.meta.url)));
    const index = conceptIndex(data);
    assert.equal(data.year, 2026); assert.ok(data.concepts.length > 60000);
    const terminology = async (a, b) => compareConcepts(index, a, b);
    const never = () => { throw new Error('Resolved terms must not run the model'); };
    for (const [expected, response] of [['infarction', 'infarct'], ['myocardial infarction', 'myocardial infarct'], ['myocardial infarction', 'heart attack'], ['metastasis', 'metastases']]) {
        const result = await gradeEquivalence({ expected, response }, never, terminology);
        assert.equal(result.reason, 'same-concept', `${expected} / ${response}`);
        assert.equal(result.correct, true);
    }
    for (const [expected, response] of [['infarction', 'ischemia'], ['infarction', 'necrosis'], ['programmed cell death', 'apoptosis']]) {
        assert.equal((await gradeEquivalence({ expected, response }, never, terminology)).correct, false);
    }
    const ambiguous = conceptIndex({ concepts: [['A', ['MI', 'myocardial infarction']], ['B', ['MI', 'mitral insufficiency']]] });
    assert.equal(compareConcepts(ambiguous, 'MI', 'myocardial infarction'), null);
    let calls = 0;
    assert.equal((await gradeEquivalence({ expected: 'myocardial infarction', response: 'MI' }, async () => { calls++; return scores(.6); }, async (a, b) => compareConcepts(ambiguous, a, b))).status, 'uncertain');
    assert.equal(calls, 1);
});

test('smart mode uses both entailment directions and threshold', async () => {
    assert.equal((await grade('infarction', 'infarct', 'smart', async () => scores(.85))).correct, true);
    assert.equal((await grade('infarction', 'infarct', 'smart', async () => scores(.80))).status, 'uncertain');
    assert.equal((await grade('infarction', 'infarct', 'smart', async () => scores(.94))).correct, true);
    assert.equal((await grade('thrombus', 'thrombi', 'smart', async () => scores(.1))).correct, true);
    assert.equal((await grade('thrombus', 'thrombi', 'exact', async () => scores(.99))).correct, false);
    assert.equal((await grade('infarction', 'ischemia', 'smart', async () => scores(.99, .6))).correct, false);
    assert.equal((await grade('renal failure', 'failure', 'smart', async () => ({ ...scores(.99), backward: { entailment: .1, contradiction: .01 } }))).correct, false);
});

test('context is sent to local inference; unavailable, oversized or invalid inference is uncertain', async () => {
    const result = await grade('kidney', 'renal', 'standard', async pair => {
        assert.equal(pair.prompt, 'What organ is affected?'); assert.equal(pair.reference, 'kidney'); assert.equal(pair.candidate, 'renal');
        return scores(.65);
    }, { prompt: 'What organ is affected?' });
    assert.equal(result.status, 'uncertain');
    assert.equal((await grade('infarction', 'infarct', 'standard', () => { throw new Error('Offline'); })).reason, 'model-unavailable');
    assert.equal((await grade('infarction', 'infarct', 'standard', async () => ({ uncertainReason: 'too-long' }))).status, 'uncertain');
    assert.equal((await grade('infarction', 'infarct', 'standard', async () => scores(NaN))).status, 'uncertain');
});

test('manual correction changes study credit without training or reusing accepted answers', async () => {
    const d = prepareDeck({ title: 'Test', cards: [{ term: 'infarction', definition: 'Diagnosis' }] });
    const session = createSession(d, {}, { types: ['written'] });
    const judgement = await grade('infarction', 'infarct', 'standard', async () => scores(.6));
    const submitted = submitAnswer(session, d, 'infarct', 100, judgement);
    assert.equal(submitted.feedback.gradingStatus, 'uncertain'); assert.equal(submitted.feedback.correct, false);
    assert.equal(submitted.facts[session.current.key].wrong, 1);
    const corrected = overrideCorrect(submitted, 101);
    assert.equal(corrected.facts[session.current.key].wrong, 0); assert.equal(corrected.facts[session.current.key].correct, 1);
    assert.deepEqual(d.cards[0].termAliases, []);
    let calls = 0;
    assert.equal((await grade('infarction', 'infarct', 'standard', async () => { calls++; return scores(.6); })).status, 'uncertain');
    assert.equal(calls, 1);
});

test('every accepted written response differing from the displayed original requires confirmation', () => {
    const d = prepareDeck({ title: 'Confirmation', cards: [{ term: '**myocardial infarction**', definition: 'Diagnosis', termAliases: ['MI'] }] });
    const session = createSession(d, {}, { types: ['written'] });
    const exact = { status: 'correct', correct: true, reason: 'exact' };
    assert.equal(submitAnswer(session, d, 'myocardial infarction', 100, exact).feedback.requiresAcknowledgement, false);
    for (const response of ['Myocardial infarction', 'myocardial infarction!', 'myocardialinfarction', 'MI']) {
        const result = submitAnswer(session, d, response, 100, exact);
        assert.equal(result.feedback.requiresAcknowledgement, true);
        assert.equal(result.feedback.expected, '**myocardial infarction**');
        const wrong = overrideCorrect(result, 101, false);
        assert.equal(wrong.feedback.correct, false); assert.equal(wrong.feedback.requiresAcknowledgement, false);
        assert.equal(wrong.facts[session.current.key].correct, 0); assert.equal(wrong.facts[session.current.key].wrong, 1);
        assert.equal(overrideCorrect(wrong, 102).feedback.requiresAcknowledgement, true);
    }
});

test('NLI labels come from model config and logits are normalized stably', () => {
    const result = nliScores([1000, 999, 998], { 0: 'entailment', 1: 'neutral', 2: 'contradiction' });
    assert.ok(result.entailment > result.neutral && result.neutral > result.contradiction);
    assert.ok(Math.abs(Object.values(result).reduce((a, b) => a + b) - 1) < 1e-9);
    assert.throws(() => nliScores([1, 2, 3], {}));
});

test('smart mode accepts singular/plural, minor typos and ignores punctuation/parentheses', async () => {
    const never = () => { throw new Error('Approximate match should resolve without model'); };
    // Singular / Plural (s, es, ies, Latin plurals)
    assert.equal((await grade('erythrocytes', 'erythrocyte', 'smart', never)).correct, true);
    assert.equal((await grade('kidneys', 'kidney', 'smart', never)).correct, true);
    assert.equal((await grade('kidney', 'kidneys', 'smart', never)).correct, true);
    assert.equal((await grade('arteries', 'artery', 'smart', never)).correct, true);
    assert.equal((await grade('artery', 'arteries', 'smart', never)).correct, true);
    assert.equal((await grade('thrombus', 'thrombi', 'smart', never)).correct, true);
    assert.equal((await grade('metastases', 'metastasis', 'smart', never)).correct, true);

    // Minor spelling typos in smart mode
    assert.equal((await grade('hemorrhage', 'hemorrage', 'smart', never)).correct, true);
    assert.equal((await grade('mitochondria', 'mitochondra', 'smart', never)).correct, true);
    assert.equal((await grade('hemorrhage', 'hemorage', 'smart', never)).correct, true);
    assert.equal((await grade('myocardial infarction', 'infarction myocardial', 'smart', never)).correct, true);

    // Punctuation and parentheses omission
    assert.equal((await grade('Intradermal (melanocytic) nevus', 'Intradermal nevus.', 'smart', never)).correct, true);
    assert.equal((await grade('皮內痣（黑色素細胞痣）', '皮內痣。', 'smart', never)).correct, true);

    // Conjunction and item reordering in smart mode
    const atheromaRef = 'Fibrous cap with smooth muscle cells and collagen\nNecrotic core with cholesterol clefts and foam cells\nMacrophages and lymphocytes';
    const atheromaCand = 'Fibrous cap with smooth muscle cells and collagen\nNecrotic core with foam cells and cholesterol clefts\nMacrophages and lymphocytes';
    assert.equal((await grade(atheromaRef, atheromaCand, 'smart', never)).correct, true);
    assert.equal((await grade('纖維帽（平滑肌細胞與膠原蛋白）', '纖維帽（膠原蛋白與平滑肌細胞）', 'smart', never)).correct, true);

    // Critical conflicts still strictly rejected even in smart mode
    assert.equal((await grade('5 mg', '50 mg', 'smart', never)).correct, false);
    assert.equal((await grade('良性腫瘤', '惡性腫瘤', 'smart', never)).correct, false);
    assert.equal((await grade('CD4+', 'CD4-', 'smart', never)).correct, false);
});

test('retyping criteria uses session grading and spelling diff identifies mismatch', async () => {
    const { gradeAnswer, findClosestAnswer, spellingFeedback, isPunctuationOrPluralMatch } = await import('../src/features/flashcard/model.js');
    assert.equal(gradeAnswer('erythrocyte', ['erythrocytes'], 'relaxed'), true);
    assert.equal(gradeAnswer('erythrocyte', ['erythrocytes'], 'standard'), true);
    assert.equal(gradeAnswer('erythrocyte', ['erythrocytes'], 'exact'), false);
    assert.equal(gradeAnswer('hemorrage', ['hemorrhage'], 'standard'), true);
    assert.equal(gradeAnswer('hemorrage', ['hemorrhage'], 'exact'), false);

    // Multiline medical text with punctuation and singular/plural s difference (user screenshot case)
    const ref = 'Infiltrative growth, stromal invasion Uniform cells with pink cytoplasm, round to oval nuclei, "salt and pepper" chromatin Islands, nests, trabeculae, glands';
    const cand = 'Infiltrative growth stromal invasion\nUniform cells with pink cytoplasm round to oval nuclei salt and pepper chromatin\nIsland nests trabeculae glands';
    assert.equal(isPunctuationOrPluralMatch(ref, cand), true);
    assert.equal(gradeAnswer(cand, [ref], 'standard'), true);

    const atheromaRef = 'Fibrous cap with smooth muscle cells and collagen\nNecrotic core with cholesterol clefts and foam cells\nMacrophages and lymphocytes';
    const atheromaCand = 'Fibrous cap with smooth muscle cells and collagen\nNecrotic core with foam cells and cholesterol clefts\nMacrophages and lymphocytes';
    assert.equal(gradeAnswer(atheromaCand, [atheromaRef], 'standard'), true);

    const closest = findClosestAnswer('kidney', ['liver', 'kidneys']);
    assert.equal(closest, 'kidneys');
    const diff = spellingFeedback('kidney', closest);
    assert.equal(diff.distance, 1);
    assert.ok(diff.expected.some(p => p.incorrect && p.text === 's'));

    const screenshotDiff = spellingFeedback(cand, ref);
    assert.ok(screenshotDiff.distance > 0);
    // Differences are only punctuation, newlines, and s
    const isPunctOrS = part => /^[^\p{L}\p{N}]+$/gu.test(part.text) || /^[^\p{L}\p{N}]*(?:s|es|ies)[^\p{L}\p{N}]*$/iu.test(part.text);
    assert.ok(screenshotDiff.response.filter(p => p.incorrect).every(isPunctOrS));
    assert.ok(screenshotDiff.expected.filter(p => p.incorrect).every(isPunctOrS));
});

test('reordered lines, numbered lists, and comma-separated items count as correct in both exact and smart modes', async () => {
    const { gradeAnswer } = await import('../src/features/flashcard/model.js');
    const never = () => { throw new Error('Reordered match should resolve without model'); };

    const numberedExpected = [
        '1. Lobular necroinflammatory activity: lobular inflammation with lymphocyte infiltration, hepatocyte necrosis, lobular disarray, rosette formation',
        '2. Hepatocyte swelling and giant cell transformation',
        '3. Intrahepatic and canalicular cholestasis',
        '4. (Mild portal inflammation)'
    ].join('\n');

    // Exact wording with reversed line order and omitted list numbers / optional parenthetical
    const reorderedExact = [
        'Intrahepatic and canalicular cholestasis',
        'Hepatocyte swelling and giant cell transformation',
        'Lobular necroinflammatory activity: lobular inflammation with lymphocyte infiltration, lobular disarray, hepatocyte necrosis, rosette formation'
    ].join('\n');
    assert.equal((await grade(numberedExpected, reorderedExact, 'exact', never)).correct, true);
    assert.equal((await grade(numberedExpected, reorderedExact, 'smart', never)).correct, true);
    assert.equal(gradeAnswer(reorderedExact, [numberedExpected], 'exact'), true);
    assert.equal(gradeAnswer(reorderedExact, [numberedExpected], 'smart'), true);

    // User screenshot case: reversed items, wrapped line, transposition typo (inflammaiton), morphology (infiltrate/infiltration)
    const screenshotResponse = [
        'Lobular necroinflammatory activity: lobular inflammaiton with lymphocyte infiltrate, lobular disarray,',
        'hepatocyte necrosis, rosette formation',
        'intrahepatic and canalicular cholestasis',
        'hepatocyte swelling and giant cell transformation'
    ].join('\n');
    assert.equal((await grade(numberedExpected, screenshotResponse, 'smart', never)).correct, true);
    assert.equal(gradeAnswer(screenshotResponse, [numberedExpected], 'smart'), true);

    // Simple reversed comma / Chinese enumeration lists in exact mode
    assert.equal((await grade('A, B, C', 'C, B, A', 'exact', never)).correct, true);
    assert.equal((await grade('肝細胞壞死、膽汁鬱積', '膽汁鬱積、肝細胞壞死', 'exact', never)).correct, true);

    // Real numeric conflicts inside numbered lists must still be rejected
    assert.equal((await grade('1. 5 mg\n2. 10 mg', '10 mg\n50 mg', 'smart', never)).correct, false);
    assert.equal((await grade('5 mg, 50 g', '50 mg, 5 g', 'exact', never)).correct, false);
});

test('spellingFeedback aligns reordered multiline items and ignores numbered list prefixes', async () => {
    const { spellingFeedback } = await import('../src/features/flashcard/model.js');
    const expected = [
        '1. Mucosal & submucosal inflammation',
        '2. Diffuse crypt distortion',
        '3. Broad-based ulcers and pseudopolyps',
        '4. Neutrophilic cryptitis, crypt abscess',
        '5. Basal plasmacytosis',
        '6. Paneth cell metaplasia (focal)'
    ].join('\n');
    const response = [
        'diffuse distorted crypt',
        'broad ulceration and polyposis',
        'mucosal & submucosal inflammation',
        'basal plasmacytosis',
        'neutrophilic ductitis and abscess'
    ].join('\n');

    const diff = spellingFeedback(response, expected);
    const wrongResp = diff.response.filter(p => p.incorrect).map(p => p.text).join(' ');
    const wrongExp = diff.expected.filter(p => p.incorrect).map(p => p.text).join(' ');

    assert.ok(!wrongResp.includes('basal'), 'exact matched reordered line "basal plasmacytosis" must not be marked wrong');
    assert.ok(!wrongResp.includes('plasmacytosis'), 'exact matched reordered line "basal plasmacytosis" must not be marked wrong');
    assert.ok(!wrongResp.includes('mucosal'), 'matched line "mucosal & submucosal inflammation" must not be marked wrong');
    assert.ok(!wrongExp.includes('Basal plasmacytosis'), 'matched expected line "5. Basal plasmacytosis" must not be marked wrong');
    assert.ok(!wrongExp.includes('1.'), 'numbered list prefix should not be marked wrong');
    assert.ok(wrongExp.includes('Paneth cell metaplasia'), 'missing line must still be highlighted');

    // Intra-line reordered words (fibrosis) and singular/plural (strictures vs stricture)
    const exp2 = [
        '1. Fibrosis, chronic inflammation, and stricture of biliary tract around the hilum',
        '2. Prominent ductular reaction in the portal area and abundant bile plugs (cholestasis)',
        '3. Feathery degeneration of the hepatocytes'
    ].join('\n');
    const resp2 = [
        'Chronic inflammation, fibrosis, and strictures around the hilum',
        'prominent ductular reaction and bile plugs',
        'feathery degeneration of the hepatocytes'
    ].join('\n');
    const diff2 = spellingFeedback(resp2, exp2);
    const wrongResp2 = diff2.response.filter(p => p.incorrect).map(p => p.text).join(' ').toLowerCase();
    const wrongExp2 = diff2.expected.filter(p => p.incorrect).map(p => p.text).join(' ').toLowerCase();
    assert.ok(!wrongResp2.includes('fibrosis'), 'reordered word "fibrosis" must not be marked wrong');
    assert.ok(!wrongResp2.includes('stricture'), 'singular/plural "strictures" vs "stricture" must not be marked wrong');
    assert.ok(!wrongExp2.includes('fibrosis'), 'reordered word "Fibrosis" in expected must not be marked wrong');
    assert.ok(!wrongExp2.includes('stricture'), 'singular/plural "stricture" in expected must not be marked wrong');
    assert.ok(wrongExp2.includes('biliary'), 'genuinely missing "of biliary tract" must still be highlighted');
});
