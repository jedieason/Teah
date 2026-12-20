// Voice answer command parsing and Web Speech API controller for quiz mode.

const CONFIRM_EXACT = new Set([
    'confirm', 'confirmed', 'confirms', 'check', 'submit',
    '確認', '确认', '確定', '确定', '確認答案', '确认答案', '檢查答案', '检查答案', '檢查', '检查', '送出', '提交'
]);

const CONFIRM_PHONETIC = new Set([
    'conform', 'confer', 'confirming', '康鳳', '康份'
]);

const NEXT_EXACT = new Set([
    'next', '下一題', '下一题', '下題', '下题', '下一個', '下一个', '下1題', '下1题', '換下一題', '换下一题', '往下一題', '往下一题'
]);

const NEXT_PHONETIC = new Set([
    'nex', 'nest', 'necks', '下意題', '下意题', '下一體', '下一体', '耐克絲'
]);

const CLEAR_EXACT = new Set([
    'clear', '清除', '清空', '重寫', '重写', '重來', '重来'
]);

const TRUE_EXACT = new Set([
    't', 'true', 'yes', 'o', '對', '对', '正確', '正确', '是', '圈', '勾'
]);

const TRUE_PHONETIC = new Set([
    'tea', 'tee', 'ti', 'truly', 'truth', 'two', 'too', 'through', '踢', '提', '替', '梯', '體', '体'
]);

const FALSE_EXACT = new Set([
    'f', 'false', 'no', 'x', '錯', '错', '錯誤', '错误', '否', '不是', '不對', '不对', '叉', '打叉'
]);

const FALSE_PHONETIC = new Set([
    'ef', 'eff', 'fault', 'faults', 'falls', 'force', 'forth', 'faux', '艾夫', '欸夫', '诶夫', '愛夫', '爱夫', '哎夫', '阿夫', '佛斯'
]);

const LETTER_PHONETIC = {
    A: ['ay', 'ey', 'ei', 'eh', 'hey', 'alpha', '欸', '诶', '誒', 'ㄟ', '哎', '唉', '哀', '矮'],
    B: ['be', 'bee', 'bea', 'bi', 'bravo', '逼', '比', '必', '畢', '毕', '壁', '幣', '币', '閉', '闭', '避', '鼻', '筆', '笔'],
    C: ['see', 'sea', 'si', 'xi', 'cee', 'charlie', '西', '吸', '希', '息', '悉', '系', '細', '细', '戲', '戏', '溪', '稀'],
    D: ['dee', 'di', 'delta', '低', '滴', '迪', '底', '第', '弟', '帝'],
    E: ['ee', 'yi', 'echo', '伊', '依', '醫', '医', '衣', '意', '易', '義', '义', '億', '亿', '一'],
    F: ['ef', 'eff', 'foxtrot', '艾夫', '欸夫', '诶夫', '愛夫', '爱夫', '哎夫']
};

const PHONETIC_TO_LETTER = new Map();
for (const [letter, variants] of Object.entries(LETTER_PHONETIC)) {
    for (const variant of variants) PHONETIC_TO_LETTER.set(variant, letter);
}

const DESELECT_WORDS = new Set(['取消', '取消選擇', '取消选择', '取消選取', '取消选取', '移除', 'unselect', 'deselect', 'remove']);
const FILLER_WORDS = new Set([
    '請', '请', '幫我', '帮我', '我要', '選', '选', '選擇', '选择', '選項', '选项',
    '答案', '答案是', '點', '点', '點選', '点选', '勾選', '勾选', '跟', '和', '與', '与',
    '還有', '还有', '以及', '加', '然後', '然后', '再', '再來', '再来', '把', '它', '個', '个',
    'option', 'options', 'select', 'choose', 'pick', 'toggle', 'answer', 'and', 'then', 'plus', 'question', 'one', 'go', 'the'
]);

const PHRASE_REWRITES = [
    [/next\s+(?:question|one)/gi, ' next '],
    [/check\s+(?:the\s+)?answer/gi, ' confirm '],
    [/確認答案|确认答案|檢查答案|检查答案/g, ' 確認 '],
    [/取消選擇|取消选择|取消選取|取消选取/g, ' 取消 '],
    [/不對|不对|不是/g, ' 否 '],
    [/打叉/g, ' 叉 '],
    [/換下一題|换下一题|往下一題|往下一题|下一題|下一题|下1題|下1题|下一個|下一个|下題|下题/g, ' 下一題 '],
    [/下意題|下意题|下一體|下一体/g, ' 下意題 '],
    [/幫我|帮我|我要|答案是|選擇|选择|選項|选项|點選|点选|勾選|勾选|還有|还有|以及|然後|然后|再來|再来/g, ' ']
];

function normalizeTranscript(text) {
    let s = String(text || '').normalize('NFKC').trim();
    if (!s) return '';
    for (const [pattern, replacement] of PHRASE_REWRITES) {
        s = s.replace(pattern, replacement);
    }
    // Insert spaces between Latin sequences, digits, and CJK runs so mixed phrases like "A確認" or "選ABC" split cleanly.
    s = s
        .replace(/([A-Za-z]+)([\u4e00-\u9fff\u3100-\u312f])/g, '$1 $2')
        .replace(/([\u4e00-\u9fff\u3100-\u312f])([A-Za-z]+)/g, '$1 $2')
        .replace(/[，,、。.;；!！?？:：()（）\[\]【】「」『』"'`~～\-—–_/\\]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return s;
}

function splitCjkRun(token, validSet, isTrueFalse) {
    // Keep known multi-character Chinese commands intact.
    if (
        CONFIRM_EXACT.has(token) || CONFIRM_PHONETIC.has(token) ||
        NEXT_EXACT.has(token) || NEXT_PHONETIC.has(token) ||
        CLEAR_EXACT.has(token) || DESELECT_WORDS.has(token) ||
        FILLER_WORDS.has(token) ||
        (isTrueFalse && (TRUE_EXACT.has(token) || TRUE_PHONETIC.has(token) || FALSE_EXACT.has(token) || FALSE_PHONETIC.has(token))) ||
        PHONETIC_TO_LETTER.has(token)
    ) {
        return [token];
    }
    // Strip leading single-character Chinese fillers like "選" or "請" glued onto a command.
    let rest = token;
    const out = [];
    while (rest.length > 1) {
        if (rest.startsWith('取消')) {
            out.push('取消');
            rest = rest.slice(2);
            continue;
        }
        if (['選', '选', '請', '请', '點', '点', '跟', '和', '與', '与', '再'].includes(rest[0])) {
            rest = rest.slice(1);
            continue;
        }
        break;
    }
    if (!rest) return out;
    if (
        CONFIRM_EXACT.has(rest) || CONFIRM_PHONETIC.has(rest) ||
        NEXT_EXACT.has(rest) || NEXT_PHONETIC.has(rest) ||
        CLEAR_EXACT.has(rest) ||
        (isTrueFalse && (TRUE_EXACT.has(rest) || TRUE_PHONETIC.has(rest) || FALSE_EXACT.has(rest) || FALSE_PHONETIC.has(rest))) ||
        PHONETIC_TO_LETTER.has(rest)
    ) {
        out.push(rest);
        return out;
    }
    // Check if the remaining CJK run is a short sequence (2-4 chars) of pure phonetic letters (e.g. "欸逼西").
    const chars = Array.from(rest);
    if (!isTrueFalse && chars.length >= 2 && chars.length <= 4 && chars.every(ch => {
        const mapped = PHONETIC_TO_LETTER.get(ch);
        return mapped && validSet.has(mapped);
    })) {
        return out.concat(chars);
    }
    return out.concat([rest]);
}

function tokenize(normalized, validSet, isTrueFalse) {
    if (!normalized) return [];
    const rawTokens = normalized.split(' ').filter(Boolean);
    const tokens = [];
    for (const raw of rawTokens) {
        if (/^[\u4e00-\u9fff\u3100-\u312f]+$/.test(raw)) {
            tokens.push(...splitCjkRun(raw, validSet, isTrueFalse));
        } else {
            tokens.push(raw);
        }
    }
    return tokens;
}

/**
 * Parse a single transcript string into ordered quiz actions.
 * Returns { actions, quality: 'exact' | 'phonetic' } or null if not a valid command.
 */
export function parseVoiceCommand(transcript, context = {}) {
    const validOptions = (context.validOptions || []).map(o => String(o).toUpperCase());
    const validSet = new Set(validOptions);
    const isTrueFalse = Boolean(
        context.isTrueFalse ??
        (validOptions.length === 2 && validSet.has('T') && validSet.has('F'))
    );
    const isFillBlank = Boolean(context.isFillBlank);
    const isConfirmed = Boolean(context.isConfirmed);

    const normalized = normalizeTranscript(transcript);
    if (!normalized) return null;

    const tokens = tokenize(normalized, validSet, isTrueFalse);
    if (!tokens.length) return null;

    const actions = [];
    let usedPhonetic = false;
    let unknownCount = 0;
    let pendingDeselect = false;

    for (const rawToken of tokens) {
        const token = rawToken.toLowerCase();
        if (FILLER_WORDS.has(token) || FILLER_WORDS.has(rawToken)) continue;
        if (DESELECT_WORDS.has(token) || DESELECT_WORDS.has(rawToken)) {
            pendingDeselect = true;
            continue;
        }

        if (CONFIRM_EXACT.has(token) || CONFIRM_EXACT.has(rawToken)) {
            actions.push({ type: 'confirm' });
            pendingDeselect = false;
            continue;
        }
        if (CONFIRM_PHONETIC.has(token) || CONFIRM_PHONETIC.has(rawToken)) {
            actions.push({ type: 'confirm' });
            usedPhonetic = true;
            pendingDeselect = false;
            continue;
        }

        if (NEXT_EXACT.has(token) || NEXT_EXACT.has(rawToken)) {
            actions.push({ type: 'next' });
            pendingDeselect = false;
            continue;
        }
        if (NEXT_PHONETIC.has(token) || NEXT_PHONETIC.has(rawToken)) {
            actions.push({ type: 'next' });
            usedPhonetic = true;
            pendingDeselect = false;
            continue;
        }

        if (isFillBlank && (CLEAR_EXACT.has(token) || CLEAR_EXACT.has(rawToken))) {
            actions.push({ type: 'clear' });
            pendingDeselect = false;
            continue;
        }

        if (isFillBlank || isConfirmed) {
            unknownCount++;
            continue;
        }

        if (isTrueFalse) {
            if (TRUE_EXACT.has(token) || TRUE_EXACT.has(rawToken)) {
                actions.push({ type: 'option', option: 'T', mode: pendingDeselect ? 'deselect' : 'toggle' });
                pendingDeselect = false;
                continue;
            }
            if (FALSE_EXACT.has(token) || FALSE_EXACT.has(rawToken)) {
                actions.push({ type: 'option', option: 'F', mode: pendingDeselect ? 'deselect' : 'toggle' });
                pendingDeselect = false;
                continue;
            }
            if (TRUE_PHONETIC.has(token) || TRUE_PHONETIC.has(rawToken)) {
                actions.push({ type: 'option', option: 'T', mode: pendingDeselect ? 'deselect' : 'toggle' });
                usedPhonetic = true;
                pendingDeselect = false;
                continue;
            }
            if (FALSE_PHONETIC.has(token) || FALSE_PHONETIC.has(rawToken)) {
                actions.push({ type: 'option', option: 'F', mode: pendingDeselect ? 'deselect' : 'toggle' });
                usedPhonetic = true;
                pendingDeselect = false;
                continue;
            }
            unknownCount++;
            continue;
        }

        // Standard single/multi-choice options (A-L)
        const upper = rawToken.toUpperCase();
        // 1. Single exact option letter (e.g. "A", "b")
        if (upper.length === 1 && validSet.has(upper)) {
            actions.push({ type: 'option', option: upper, mode: pendingDeselect ? 'deselect' : 'toggle' });
            pendingDeselect = false;
            continue;
        }

        // 2. Check single-letter phonetic homophones BEFORE multi-letter splitting
        // so lowercase "be" / "bee" / "dee" / "see" / "sea" maps to B / D / C instead of B+E / D+E+E.
        const isLowercaseEnglishWord = /^[a-z]{2,}$/.test(rawToken);
        const phoneticLetter = PHONETIC_TO_LETTER.get(token) || PHONETIC_TO_LETTER.get(rawToken);
        if (phoneticLetter && validSet.has(phoneticLetter) && (isLowercaseEnglishWord || !/^[A-Za-z]+$/.test(rawToken))) {
            actions.push({ type: 'option', option: phoneticLetter, mode: pendingDeselect ? 'deselect' : 'toggle' });
            usedPhonetic = true;
            pendingDeselect = false;
            continue;
        }

        // 3. Clustered option letters (e.g. "ABC", "BD", "ace", "ABCD")
        if (/^[A-L]{2,12}$/.test(upper) && Array.from(upper).every(ch => validSet.has(ch))) {
            for (const ch of upper) {
                actions.push({ type: 'option', option: ch, mode: pendingDeselect ? 'deselect' : 'toggle' });
            }
            pendingDeselect = false;
            continue;
        }

        // 4. Uppercase phonetic fallback (e.g. "ALPHA", "BRAVO")
        if (phoneticLetter && validSet.has(phoneticLetter)) {
            actions.push({ type: 'option', option: phoneticLetter, mode: pendingDeselect ? 'deselect' : 'toggle' });
            usedPhonetic = true;
            pendingDeselect = false;
            continue;
        }

        unknownCount++;
    }

    if (!actions.length) return null;
    // Reject noisy long sentences where most words are unrelated chatter.
    if (unknownCount > 0) return null;

    // Filter out impossible actions for the current confirmed state while preserving valid ones.
    const executable = actions.filter(action => {
        if (action.type === 'next') return isConfirmed;
        if (action.type === 'confirm' || action.type === 'option' || action.type === 'clear') return !isConfirmed;
        return true;
    });
    if (!executable.length) return null;

    return {
        actions: executable,
        quality: usedPhonetic ? 'phonetic' : 'exact'
    };
}

/**
 * Evaluate all SpeechRecognition alternatives and select the highest-confidence valid command.
 * Prioritizes exact matches across alternatives before falling back to phonetic homophones.
 */
export function pickBestVoiceCommand(alternatives, context = {}) {
    const list = (alternatives || []).map(a => String(a ?? '').trim()).filter(Boolean);
    if (!list.length) return null;

    let bestPhonetic = null;
    for (const transcript of list) {
        const parsed = parseVoiceCommand(transcript, context);
        if (!parsed) continue;
        if (parsed.quality === 'exact') {
            return { ...parsed, transcript };
        }
        if (!bestPhonetic) {
            bestPhonetic = { ...parsed, transcript };
        }
    }
    if (bestPhonetic) return bestPhonetic;

    // For unconfirmed fill-in-the-blank questions, allow direct voice dictation.
    if (context.isFillBlank && !context.isConfirmed) {
        return {
            actions: [{ type: 'dictate', text: list[0] }],
            quality: 'dictation',
            transcript: list[0]
        };
    }

    return null;
}

export function getSpeechRecognitionCtor(win = typeof window !== 'undefined' ? window : null) {
    if (!win) return null;
    return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function createVoiceQuizController({
    getContext,
    onActions,
    onStateChange,
    onTranscript,
    onError,
    lang = 'zh-TW',
    win = typeof window !== 'undefined' ? window : null
}) {
    let active = false;
    let recognition = null;
    let restartTimer = null;
    let processedIndex = 0;

    function clearRestart() {
        if (restartTimer) {
            clearTimeout(restartTimer);
            restartTimer = null;
        }
    }

    function stop(reason = 'user') {
        active = false;
        clearRestart();
        const instance = recognition;
        recognition = null;
        if (instance) {
            instance.onresult = null;
            instance.onerror = null;
            instance.onend = null;
            instance.onstart = null;
            try { instance.stop(); } catch {}
        }
        onStateChange?.({ active: false, reason });
    }

    function launch() {
        const Ctor = getSpeechRecognitionCtor(win);
        if (!Ctor) {
            active = false;
            onStateChange?.({ active: false, reason: 'unsupported' });
            onError?.({ code: 'unsupported', message: '此瀏覽器不支援語音辨識，請使用 Chrome、Edge 或 Safari。' });
            return false;
        }

        const instance = new Ctor();
        recognition = instance;
        processedIndex = 0;
        instance.lang = lang;
        instance.continuous = true;
        instance.interimResults = true;
        instance.maxAlternatives = 5;

        instance.onstart = () => {
            if (!active || recognition !== instance) return;
            onStateChange?.({ active: true, listening: true });
        };

        instance.onresult = (event) => {
            if (!active || recognition !== instance) return;
            const results = event.results;
            if (!results || !results.length) return;

            let latestInterim = '';
            const startIdx = Math.max(processedIndex, event.resultIndex || 0);
            for (let i = startIdx; i < results.length; i++) {
                const res = results[i];
                if (!res || !res.length) continue;
                if (res.isFinal) {
                    processedIndex = i + 1;
                    const alternatives = [];
                    for (let j = 0; j < res.length; j++) {
                        if (res[j]?.transcript) alternatives.push(res[j].transcript);
                    }
                    const rawPrimary = alternatives[0] || '';
                    const ctx = getContext ? getContext() : {};
                    const matched = pickBestVoiceCommand(alternatives, ctx);
                    if (matched) {
                        onTranscript?.({ isFinal: true, transcript: matched.transcript, matched: true, actions: matched.actions });
                        onActions?.(matched.actions, matched);
                    } else if (rawPrimary.trim()) {
                        onTranscript?.({ isFinal: true, transcript: rawPrimary.trim(), matched: false, actions: [] });
                    }
                } else {
                    const text = res[0]?.transcript?.trim();
                    if (text) latestInterim = text;
                }
            }

            if (latestInterim) {
                onTranscript?.({ isFinal: false, transcript: latestInterim, matched: false, actions: [] });
            }
        };

        instance.onerror = (event) => {
            if (recognition !== instance) return;
            const code = event?.error || 'unknown';
            if (code === 'no-speech' || code === 'aborted') {
                // Benign silence/restart errors; let onend restart if still active.
                return;
            }
            if (code === 'not-allowed' || code === 'service-not-allowed') {
                stop('permission-denied');
                onError?.({ code, message: '無法使用麥克風，請允許瀏覽器麥克風權限。' });
                return;
            }
            if (code === 'audio-capture') {
                stop('no-mic');
                onError?.({ code, message: '偵測不到麥克風裝置，請確認麥克風連線。' });
                return;
            }
            onError?.({ code, message: '語音辨識發生錯誤，正在重新連線…' });
        };

        instance.onend = () => {
            if (recognition !== instance) return;
            recognition = null;
            if (!active) return;
            clearRestart();
            restartTimer = setTimeout(() => {
                if (active) launch();
            }, 160);
        };

        try {
            instance.start();
            return true;
        } catch (err) {
            stop('start-failed');
            onError?.({ code: 'start-failed', message: '無法啟動語音辨識，請再試一次。', err });
            return false;
        }
    }

    function start() {
        if (active) return true;
        const Ctor = getSpeechRecognitionCtor(win);
        if (!Ctor) {
            onStateChange?.({ active: false, reason: 'unsupported' });
            onError?.({ code: 'unsupported', message: '此瀏覽器不支援語音辨識，請使用 Chrome、Edge 或 Safari。' });
            return false;
        }
        active = true;
        onStateChange?.({ active: true, listening: false });
        return launch();
    }

    function toggle() {
        if (active) {
            stop('user');
            return false;
        }
        return start();
    }

    return {
        start,
        stop,
        toggle,
        isActive: () => active
    };
}
