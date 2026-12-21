// Voice answer command parsing and Web Speech API controller for quiz mode.

const CONFIRM_EXACT = new Set([
    'confirm', 'confirmed', 'confirms', 'check', 'submit',
    '確認', '确认', '確定', '确定', '確認答案', '确认答案', '檢查答案', '检查答案',
    '檢查', '检查', '送出', '提交', '交卷', '對答案', '对答案', '看答案'
]);

const CONFIRM_PHONETIC = new Set([
    'conform', 'conforms', 'confer', 'confirming', '康鳳', '康份'
]);

const NEXT_EXACT = new Set([
    'next', '下一題', '下一题', '下題', '下题', '下一個', '下一个', '下1題', '下1题',
    '換下一題', '换下一题', '往下一題', '往下一题', '換題', '换题', '跳題', '跳题'
]);

const NEXT_PHONETIC = new Set([
    'nex', 'nest', 'necks', 'nets', 'neks', 'nexts', 'continue',
    '下一', '下意題', '下意题', '下一體', '下一体', '繼續', '继续', '耐克絲'
]);

const CLEAR_EXACT = new Set([
    'clear', '清除', '清空', '重寫', '重写', '重來', '重来'
]);

const TRUE_EXACT = new Set([
    't', 'true', 'yes', 'o', '1', '一', '對', '对', '對的', '对的',
    '正確', '正确', '是', '是的', '沒錯', '没错', '圈', '勾', '真的'
]);

const TRUE_PHONETIC = new Set([
    'tea', 'tee', 'ti', 'truly', 'truth', 'through', '踢', '提', '替', '梯', '體', '体'
]);

const FALSE_EXACT = new Set([
    'f', 'false', 'no', 'x', '2', '二', '兩', '两', '非', '錯', '错', '錯的', '错的',
    '錯誤', '错误', '否', '不是', '不對', '不对', '不正確', '不正确', '叉', '打叉', '假的'
]);

const FALSE_PHONETIC = new Set([
    'ef', 'eff', 'fault', 'faults', 'falls', 'force', 'forth', 'faux',
    '艾夫', '欸夫', '诶夫', '愛夫', '爱夫', '哎夫', '阿夫', '佛斯', '飛', '飞', '肥', '廢', '废'
]);

const CJK_TF_STRONG_TRUE = new Set(['正確', '正确', '沒錯', '没错', '是的', '對的', '对的', '真的']);
const CJK_TF_STRONG_FALSE = new Set(['錯誤', '错误', '不對', '不对', '不是', '不正確', '不正确', '打叉', '錯的', '错的', '假的', '非']);

const NUMBER_TO_INDEX = new Map([
    ['1', 0], ['一', 0], ['壹', 0], ['one', 0],
    ['2', 1], ['二', 1], ['貳', 1], ['贰', 1], ['兩', 1], ['两', 1], ['two', 1],
    ['3', 2], ['三', 2], ['參', 2], ['参', 2], ['three', 2],
    ['4', 3], ['四', 3], ['肆', 3], ['four', 3],
    ['5', 4], ['五', 4], ['伍', 4], ['five', 4],
    ['6', 5], ['六', 5], ['陸', 5], ['陆', 5], ['six', 5],
    ['7', 6], ['七', 6], ['seven', 6],
    ['8', 7], ['八', 7], ['eight', 7]
]);

const CJK_DIGIT_CHARS = new Set(['一', '二', '兩', '两', '三', '四', '五', '六', '七', '八']);

const LETTER_PHONETIC = {
    A: ['ay', 'ey', 'ei', 'eh', 'hey', 'alpha', '欸', '诶', '誒', 'ㄟ', '哎', '唉', '哀', '矮'],
    B: ['be', 'bee', 'bea', 'bi', 'bravo', '逼', '比', '必', '畢', '毕', '壁', '幣', '币', '閉', '闭', '避', '鼻', '筆', '笔'],
    C: ['see', 'sea', 'si', 'xi', 'cee', 'charlie', '西', '吸', '希', '息', '悉', '系', '細', '细', '戲', '戏', '溪', '稀'],
    D: ['dee', 'di', 'delta', '低', '滴', '迪', '底', '弟', '帝'],
    E: ['ee', 'yi', 'echo', '伊', '依', '醫', '医', '衣', '意', '易', '義', '义', '億', '亿'],
    F: ['ef', 'eff', 'foxtrot', '艾夫', '欸夫', '诶夫', '愛夫', '爱夫', '哎夫']
};

const PHONETIC_TO_LETTER = new Map();
for (const [letter, variants] of Object.entries(LETTER_PHONETIC)) {
    for (const variant of variants) PHONETIC_TO_LETTER.set(variant, letter);
}

const DESELECT_WORDS = new Set(['取消', '取消選擇', '取消选择', '取消選取', '取消选取', '取消掉', '移除', '拿掉', '不要', '不要了', 'unselect', 'deselect', 'remove']);

const FILLER_WORDS = new Set([
    '請', '请', '幫我', '帮我', '我要', '我', '覺得', '觉得', '感覺', '感觉', '猜', '想', '想要',
    '應該', '应该', '好像', '可能', '大概', '就是', '這題', '这题', '這個', '这个', '這', '这', '那', '那就', '那我',
    '選', '选', '選擇', '选择', '選項', '选项', '答案', '答案是', '點', '点', '點選', '点选', '勾', '勾選', '勾选', '勾起來', '勾起来',
    '跟', '和', '與', '与', '還有', '还有', '以及', '加', '加上', '然後', '然后', '再', '再來', '再来', '先', '把', '它', '個', '个', '第',
    '好', '好喔', '好哦', '好了', '好的', '行', '嗯', '喔', '哦', '啊', '呀', '啦', '吧', '呢', '嗎', '吗', '的', '了', '走', '走吧', '換', '换', '改', '改成', '看懂', '看完', '懂', '沒問題', '没问题', '可以', '就',
    'ok', 'okay', 'uh', 'um', 'hmm', 'oh', 'well', 'so', 'yeah', 'yep', 'alright',
    'option', 'options', 'number', 'select', 'choose', 'pick', 'toggle', 'answer', 'and', 'then', 'plus', 'question', 'one', 'go', 'the', 'is', 'its', 'it', 'i', 'think'
]);

const ANSWER_CUE_RE = /(?:覺得是|觉得是|感覺是|感觉是|應該是|应该是|好像是|可能是|答案是|就是|改成|換成|换成|改選|改选|點選|点选|勾選|勾选|選擇|选择|選項|选项|取消|第|選|选|是)$/;

const PHRASE_REWRITES = [
    [/next\s+(?:question|one)/gi, ' next '],
    [/check\s+(?:the\s+)?answer/gi, ' confirm '],
    [/確認答案|确认答案|檢查答案|检查答案|對答案|对答案|看答案/g, ' 確認 '],
    [/[確确缺卻却][認认任人定]/g, ' 確認 '],
    [/取消選擇|取消选择|取消選取|取消选取|取消掉/g, ' 取消 '],
    [/不要了|不要|拿掉/g, ' 取消 '],
    [/不正確|不正确/g, ' 不正確 '],
    [/不對|不对|不是/g, ' 否 '],
    [/沒錯|没错/g, ' 沒錯 '],
    [/打叉/g, ' 叉 '],
    [/[換换往跳過过]?[下夏嚇瞎][一1意醫医以已依益藝艺議议異异]?[題题體体提梯踢集級级季期起齊齐奇其棋騎骑岐底地滴頁页條条個个張张回關关局次筆笔]/g, ' 下一題 '],
    [/換題|换题|跳題|跳题/g, ' 下一題 '],
    [/檢查|检查|送出|提交|交卷/g, ' 確認 '],
    [/正確|正确|錯誤|错误/g, ' $& ']
];

const CJK_FILLER_PREFIXES = [
    '我覺得應該', '我觉得应该', '我覺得是', '我觉得是', '我覺得', '我觉得',
    '我感覺是', '我感觉是', '我感覺', '我感觉', '我猜是', '我猜', '我想選', '我想选', '我要選', '我要选', '我要',
    '這題應該是', '这题应该是', '這題應該', '这题应该', '這題是', '这题是', '這題選', '这题选', '這題', '这题',
    '應該是', '应该是', '應該選', '应该选', '應該', '应该',
    '好像是', '可能是', '大概是', '答案是', '就是',
    '沒問題', '没问题', '看懂了', '看完了', '準備好', '准备好', '幫我選', '帮我选', '幫我', '帮我',
    '那就選', '那就选', '那就', '那我選', '那我选', '那我',
    '好喔', '好哦', '好了', '好的', '走吧', '可以', '然後', '然后', '還有', '还有', '以及',
    '選擇', '选择', '選項', '选项', '點選', '点选', '勾選', '勾选', '勾起來', '勾起来',
    '改成', '換成', '换成', '改選', '改选', '再來', '再来', '加上',
    '取消', '第', '好', '嗯', '喔', '哦', '那', '就', '先', '再', '把', '請', '请', '選', '选', '點', '点', '勾', '跟', '和', '與', '与', '是', '的', '了', '吧', '啦', '嗎', '吗', '呀', '呢', '換', '换', '改', '都', '也', '還', '还'
];

const CJK_FILLER_SUFFIXES = [
    '勾起來', '勾起来', '取消掉', '取消', '不要了', '不要', '拿掉',
    '個', '个', '吧', '啦', '喔', '哦', '了', '的', '呢', '嗎', '吗', '呀', '啊', '好了', '好'
];

function normalizeTranscript(text) {
    let s = String(text || '').normalize('NFKC').trim();
    if (!s) return '';
    for (const [pattern, replacement] of PHRASE_REWRITES) {
        s = s.replace(pattern, replacement);
    }
    // Separate Latin, digits, and CJK runs so mixed phrases like "我覺得是2", "選1跟3", "好下一題" split cleanly.
    s = s
        .replace(/([A-Za-z]+)([\u4e00-\u9fff\u3100-\u312f0-9])/g, '$1 $2')
        .replace(/([\u4e00-\u9fff\u3100-\u312f0-9])([A-Za-z]+)/g, '$1 $2')
        .replace(/([0-9]+)([\u4e00-\u9fff\u3100-\u312f])/g, '$1 $2')
        .replace(/([\u4e00-\u9fff\u3100-\u312f])([0-9]+)/g, '$1 $2')
        .replace(/[，,、。.;；!！?？:：()（）\[\]【】「」『』"'`~～\-—–_/\\]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return s;
}

function isKnownCjkAtom(token, isTrueFalse) {
    return (
        CONFIRM_EXACT.has(token) || CONFIRM_PHONETIC.has(token) ||
        NEXT_EXACT.has(token) || NEXT_PHONETIC.has(token) ||
        CLEAR_EXACT.has(token) || DESELECT_WORDS.has(token) ||
        FILLER_WORDS.has(token) ||
        NUMBER_TO_INDEX.has(token) ||
        (isTrueFalse && (TRUE_EXACT.has(token) || TRUE_PHONETIC.has(token) || FALSE_EXACT.has(token) || FALSE_PHONETIC.has(token))) ||
        PHONETIC_TO_LETTER.has(token)
    );
}

function splitCjkRun(token, validOptions, validSet, isTrueFalse) {
    if (isKnownCjkAtom(token, isTrueFalse)) return [{ text: token, hadCue: false }];

    // Preserve "是" when it is the final meaningful char in a True/False sentence (e.g. "這題是", "我選是")
    if (isTrueFalse && (token.endsWith('是') || token.endsWith('是的'))) {
        const stem = token.endsWith('是的') ? token.slice(0, -2) : token.slice(0, -1);
        const tail = token.endsWith('是的') ? '是的' : '是';
        if (stem && splitCjkRun(stem, validOptions, validSet, isTrueFalse).every(t => t.isPureFiller || FILLER_WORDS.has(t.text))) {
            return [{ text: tail, hadCue: true }];
        }
    }

    let rest = token;
    const leading = [];
    const trailing = [];
    let hadCue = false;

    let changed = true;
    while (changed && rest.length > 0) {
        changed = false;
        if (isKnownCjkAtom(rest, isTrueFalse) && !FILLER_WORDS.has(rest)) break;
        for (const prefix of CJK_FILLER_PREFIXES) {
            if (rest.startsWith(prefix) && rest.length > prefix.length) {
                if (prefix === '取消') {
                    leading.push({ text: '取消', hadCue: false });
                    hadCue = true;
                } else if (ANSWER_CUE_RE.test(prefix)) {
                    hadCue = true;
                }
                rest = rest.slice(prefix.length);
                changed = true;
                break;
            }
        }
    }

    changed = true;
    while (changed && rest.length > 0) {
        changed = false;
        if (isKnownCjkAtom(rest, isTrueFalse) && !FILLER_WORDS.has(rest)) break;
        for (const suffix of CJK_FILLER_SUFFIXES) {
            if (rest.endsWith(suffix) && rest.length > suffix.length) {
                if (['取消', '取消掉', '不要', '不要了', '拿掉'].includes(suffix)) {
                    trailing.unshift({ text: '取消', hadCue: false });
                }
                rest = rest.slice(0, -suffix.length);
                changed = true;
                break;
            }
        }
    }

    if (!rest) return [...leading, ...trailing];

    // Split embedded Chinese conjunctions between option digits/letters (e.g. "一跟三", "二和四", "一與三")
    const conjParts = rest.split(/[跟和與与及]/).filter(Boolean);
    if (conjParts.length >= 2 && conjParts.every(p => NUMBER_TO_INDEX.has(p) || PHONETIC_TO_LETTER.has(p))) {
        return [...leading, ...conjParts.map(p => ({ text: p, hadCue })), ...trailing];
    }

    if (isKnownCjkAtom(rest, isTrueFalse)) {
        return [...leading, { text: rest, hadCue }, ...trailing];
    }

    const chars = Array.from(rest);
    // Check if the remaining CJK run is a multi-select Chinese digit cluster (e.g. "一二三", "二四")
    if (!isTrueFalse && chars.length >= 2 && chars.length <= 6 && chars.every(ch => {
        if (!CJK_DIGIT_CHARS.has(ch)) return false;
        const idx = NUMBER_TO_INDEX.get(ch);
        return idx !== undefined && idx < validOptions.length;
    })) {
        return [...leading, ...chars.map(ch => ({ text: ch, hadCue })), ...trailing];
    }

    // Check if the remaining CJK run is a short sequence (2-4 chars) of pure phonetic letters (e.g. "欸逼西").
    if (!isTrueFalse && chars.length >= 2 && chars.length <= 4 && chars.every(ch => {
        const mapped = PHONETIC_TO_LETTER.get(ch);
        return mapped && validSet.has(mapped);
    })) {
        return [...leading, ...chars.map(ch => ({ text: ch, hadCue })), ...trailing];
    }

    // Check if the entire remaining CJK run is composed purely of filler prefixes (e.g. "我覺得是" before "2" or "B")
    let probe = rest;
    let probeChanged = true;
    let probeCue = hadCue;
    while (probeChanged && probe.length > 0) {
        probeChanged = false;
        for (const prefix of CJK_FILLER_PREFIXES) {
            if (probe.startsWith(prefix)) {
                if (ANSWER_CUE_RE.test(prefix)) probeCue = true;
                probe = probe.slice(prefix.length);
                probeChanged = true;
                break;
            }
        }
    }
    if (!probe) {
        return [...leading, { text: rest, hadCue: probeCue, isPureFiller: true }, ...trailing];
    }

    return [...leading, { text: rest, hadCue: ANSWER_CUE_RE.test(rest) }, ...trailing];
}

function tokenize(normalized, validOptions, validSet, isTrueFalse) {
    if (!normalized) return [];
    const rawTokens = normalized.split(' ').filter(Boolean);
    const tokens = [];
    for (const raw of rawTokens) {
        if (/^[\u4e00-\u9fff\u3100-\u312f]+$/.test(raw)) {
            tokens.push(...splitCjkRun(raw, validOptions, validSet, isTrueFalse));
        } else {
            tokens.push({ text: raw, hadCue: false });
        }
    }
    return tokens;
}

function isFuzzyNextEnglish(token) {
    return /^ne[xscktz]{1,3}s?$/.test(token);
}

function isFuzzyConfirmEnglish(token) {
    return /^conf[ieou]r?m?s?$/.test(token);
}

function isTfValueToken(raw) {
    const low = raw.toLowerCase();
    return (
        (raw !== '是' && (TRUE_EXACT.has(low) || TRUE_EXACT.has(raw) || TRUE_PHONETIC.has(low) || TRUE_PHONETIC.has(raw))) ||
        FALSE_EXACT.has(low) || FALSE_EXACT.has(raw) || FALSE_PHONETIC.has(low) || FALSE_PHONETIC.has(raw)
    );
}

/**
 * Parse a single transcript string into ordered quiz actions.
 * Supports 1/2/3/4/5 and A/B/C/D/E selection, True/False (是非/對錯/T/F/True/False),
 * fuzzy confirm/next matching, and natural Taiwanese Mandarin/English sentences.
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

    const tokens = tokenize(normalized, validOptions, validSet, isTrueFalse);
    if (!tokens.length) return null;

    const actions = [];
    let usedPhonetic = false;
    let unknownCjkChars = 0;
    let unknownLatinWords = 0;
    let pendingDeselect = false;
    let prevHadCue = false;

    for (let i = 0; i < tokens.length; i++) {
        const entry = tokens[i];
        const rawToken = entry.text;
        const token = rawToken.toLowerCase();
        const hadCue = entry.hadCue || prevHadCue;

        if (entry.isPureFiller) {
            prevHadCue = entry.hadCue || ANSWER_CUE_RE.test(rawToken);
            continue;
        }
        if (DESELECT_WORDS.has(token) || DESELECT_WORDS.has(rawToken)) {
            if (actions.length && actions.at(-1).type === 'option' && actions.at(-1).mode !== 'deselect') {
                const nextRaw = tokens[i + 1]?.text;
                const nextIsOption = nextRaw && (
                    (nextRaw.length === 1 && validSet.has(nextRaw.toUpperCase())) ||
                    NUMBER_TO_INDEX.has(nextRaw) || NUMBER_TO_INDEX.has(nextRaw.toLowerCase()) ||
                    PHONETIC_TO_LETTER.has(nextRaw) || PHONETIC_TO_LETTER.has(nextRaw.toLowerCase())
                );
                if (!nextIsOption) {
                    actions.at(-1).mode = 'deselect';
                    prevHadCue = false;
                    continue;
                }
            }
            pendingDeselect = true;
            prevHadCue = true;
            continue;
        }

        // Check numeric "one" BEFORE filler words when used as option 1 (e.g. "one", "選 one")
        if (!isFillBlank && !isConfirmed && !isTrueFalse && token === 'one' && validOptions.length >= 1) {
            actions.push({ type: 'option', option: validOptions[0], mode: pendingDeselect ? 'deselect' : 'toggle', quality: 'exact' });
            pendingDeselect = false;
            prevHadCue = false;
            continue;
        }

        // When already confirmed, "走" / "走吧" / "過" / "下" can also trigger next effortlessly.
        if (isConfirmed && ['走', '走吧', '過', '过', '下', 'go'].includes(token)) {
            actions.push({ type: 'next', quality: 'phonetic' });
            usedPhonetic = true;
            pendingDeselect = false;
            prevHadCue = false;
            continue;
        }

        if (FILLER_WORDS.has(token) || FILLER_WORDS.has(rawToken)) {
            prevHadCue = ANSWER_CUE_RE.test(rawToken) || ['is', 'select', 'choose', 'option', 'number'].includes(token);
            continue;
        }

        if (CONFIRM_EXACT.has(token) || CONFIRM_EXACT.has(rawToken)) {
            actions.push({ type: 'confirm', quality: 'exact' });
            pendingDeselect = false;
            prevHadCue = false;
            continue;
        }
        if (CONFIRM_PHONETIC.has(token) || CONFIRM_PHONETIC.has(rawToken) || isFuzzyConfirmEnglish(token)) {
            actions.push({ type: 'confirm', quality: 'phonetic' });
            usedPhonetic = true;
            pendingDeselect = false;
            prevHadCue = false;
            continue;
        }

        if (NEXT_EXACT.has(token) || NEXT_EXACT.has(rawToken)) {
            actions.push({ type: 'next', quality: 'exact' });
            pendingDeselect = false;
            prevHadCue = false;
            continue;
        }
        if (NEXT_PHONETIC.has(token) || NEXT_PHONETIC.has(rawToken) || isFuzzyNextEnglish(token)) {
            actions.push({ type: 'next', quality: 'phonetic' });
            usedPhonetic = true;
            pendingDeselect = false;
            prevHadCue = false;
            continue;
        }

        if (isFillBlank && (CLEAR_EXACT.has(token) || CLEAR_EXACT.has(rawToken))) {
            actions.push({ type: 'clear', quality: 'exact' });
            pendingDeselect = false;
            prevHadCue = false;
            continue;
        }

        if (isFillBlank || isConfirmed) {
            if (/^[\u4e00-\u9fff\u3100-\u312f]+$/.test(rawToken)) unknownCjkChars += Array.from(rawToken).length;
            else unknownLatinWords++;
            prevHadCue = ANSWER_CUE_RE.test(rawToken);
            continue;
        }

        if (isTrueFalse) {
            if (rawToken === '是') {
                const hasLaterTf = tokens.slice(i + 1).some(t => isTfValueToken(t.text));
                if (hasLaterTf) {
                    prevHadCue = true;
                    continue;
                }
                actions.push({ type: 'option', option: 'T', mode: pendingDeselect ? 'deselect' : 'toggle', quality: 'exact' });
                pendingDeselect = false;
                prevHadCue = false;
                continue;
            }
            const isEnglishOrNumTF = ['t', 'true', 'yes', 'o', '1', 'f', 'false', 'no', 'x', '2'].includes(token);
            if (TRUE_EXACT.has(token) || TRUE_EXACT.has(rawToken)) {
                const strong = isEnglishOrNumTF || CJK_TF_STRONG_TRUE.has(rawToken) || ['對', '对', '圈', '勾', '一'].includes(rawToken) || tokens.length === 1 || hadCue;
                if (strong) {
                    actions.push({ type: 'option', option: 'T', mode: pendingDeselect ? 'deselect' : 'toggle', quality: 'exact' });
                    pendingDeselect = false;
                    prevHadCue = false;
                    continue;
                }
            }
            if (FALSE_EXACT.has(token) || FALSE_EXACT.has(rawToken)) {
                const strong = isEnglishOrNumTF || CJK_TF_STRONG_FALSE.has(rawToken) || ['錯', '错', '否', '叉', '二', '兩', '两'].includes(rawToken) || tokens.length === 1 || hadCue;
                if (strong) {
                    actions.push({ type: 'option', option: 'F', mode: pendingDeselect ? 'deselect' : 'toggle', quality: 'exact' });
                    pendingDeselect = false;
                    prevHadCue = false;
                    continue;
                }
            }
            if (TRUE_PHONETIC.has(token) || TRUE_PHONETIC.has(rawToken)) {
                if (tokens.length === 1 || hadCue) {
                    actions.push({ type: 'option', option: 'T', mode: pendingDeselect ? 'deselect' : 'toggle', quality: 'phonetic' });
                    usedPhonetic = true;
                    pendingDeselect = false;
                    prevHadCue = false;
                    continue;
                }
            }
            if (FALSE_PHONETIC.has(token) || FALSE_PHONETIC.has(rawToken)) {
                if (tokens.length === 1 || hadCue) {
                    actions.push({ type: 'option', option: 'F', mode: pendingDeselect ? 'deselect' : 'toggle', quality: 'phonetic' });
                    usedPhonetic = true;
                    pendingDeselect = false;
                    prevHadCue = false;
                    continue;
                }
            }
            if (/^[\u4e00-\u9fff\u3100-\u312f]+$/.test(rawToken)) unknownCjkChars += Array.from(rawToken).length;
            else unknownLatinWords++;
            prevHadCue = ANSWER_CUE_RE.test(rawToken);
            continue;
        }

        // Standard single/multi-choice options: 1/2/3/4/5... (mapped to validOptions[0..N-1]) AND A/B/C/D/E...
        // 1. Single number word or digit (e.g. "1", "2", "三", "four")
        const numIdx = NUMBER_TO_INDEX.get(token) ?? NUMBER_TO_INDEX.get(rawToken);
        if (numIdx !== undefined && numIdx < validOptions.length) {
            actions.push({ type: 'option', option: validOptions[numIdx], mode: pendingDeselect ? 'deselect' : 'toggle', quality: 'exact' });
            pendingDeselect = false;
            prevHadCue = false;
            continue;
        }

        // 2. Clustered digits for multi-select (e.g. "123", "13", "24", "1234")
        if (/^[1-9]{2,8}$/.test(rawToken) && Array.from(rawToken).every(ch => Number(ch) - 1 < validOptions.length)) {
            for (const ch of rawToken) {
                actions.push({ type: 'option', option: validOptions[Number(ch) - 1], mode: pendingDeselect ? 'deselect' : 'toggle', quality: 'exact' });
            }
            pendingDeselect = false;
            prevHadCue = false;
            continue;
        }

        // 3. Single exact option letter (e.g. "A", "b")
        const upper = rawToken.toUpperCase();
        if (upper.length === 1 && validSet.has(upper)) {
            actions.push({ type: 'option', option: upper, mode: pendingDeselect ? 'deselect' : 'toggle', quality: 'exact' });
            pendingDeselect = false;
            prevHadCue = false;
            continue;
        }

        // 4. Single-letter phonetic homophones BEFORE multi-letter splitting
        // so lowercase "be" / "bee" / "dee" / "see" / "sea" maps to B / D / C instead of B+E / D+E+E.
        const isLowercaseEnglishWord = /^[a-z]{2,}$/.test(rawToken);
        const phoneticLetter = PHONETIC_TO_LETTER.get(token) || PHONETIC_TO_LETTER.get(rawToken);
        if (phoneticLetter && validSet.has(phoneticLetter) && (isLowercaseEnglishWord || !/^[A-Za-z]+$/.test(rawToken))) {
            const isCjkPhonetic = !/^[A-Za-z]+$/.test(rawToken);
            if (!isCjkPhonetic || tokens.length <= 4 || hadCue) {
                actions.push({ type: 'option', option: phoneticLetter, mode: pendingDeselect ? 'deselect' : 'toggle', quality: 'phonetic' });
                usedPhonetic = true;
                pendingDeselect = false;
                prevHadCue = false;
                continue;
            }
        }

        // 5. Clustered option letters (e.g. "ABC", "BD", "ace", "ABCD")
        if (/^[A-L]{2,12}$/.test(upper) && Array.from(upper).every(ch => validSet.has(ch))) {
            for (const ch of upper) {
                actions.push({ type: 'option', option: ch, mode: pendingDeselect ? 'deselect' : 'toggle', quality: 'exact' });
            }
            pendingDeselect = false;
            prevHadCue = false;
            continue;
        }

        // 6. Uppercase phonetic fallback (e.g. "ALPHA", "BRAVO")
        if (phoneticLetter && validSet.has(phoneticLetter)) {
            actions.push({ type: 'option', option: phoneticLetter, mode: pendingDeselect ? 'deselect' : 'toggle', quality: 'phonetic' });
            usedPhonetic = true;
            pendingDeselect = false;
            prevHadCue = false;
            continue;
        }

        if (/^[\u4e00-\u9fff\u3100-\u312f]+$/.test(rawToken)) unknownCjkChars += Array.from(rawToken).length;
        else unknownLatinWords++;
        prevHadCue = ANSWER_CUE_RE.test(rawToken);
    }

    if (!actions.length) return null;

    const hasControl = actions.some(a => a.type === 'confirm' || a.type === 'next');
    if (unknownLatinWords > 0) {
        if (!(hasControl && unknownLatinWords <= 1 && unknownCjkChars <= 8)) return null;
    }
    if (unknownCjkChars > 14) return null;
    // Allow fuzzy confirm/next even with brief Chinese framing, while keeping stray CJK letter homophones strict.
    if (usedPhonetic && !hasControl && actions.every(a => a.quality === 'phonetic') && unknownCjkChars > 4) return null;

    const executable = actions
        .filter(action => {
            if (action.type === 'next') return isConfirmed;
            if (action.type === 'confirm' || action.type === 'option' || action.type === 'clear') return !isConfirmed;
            return true;
        })
        .map(({ quality: _q, ...clean }) => clean);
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
    interimDebounceMs = 340,
    multiSelectDebounceMs = 520,
    win = typeof window !== 'undefined' ? window : null
}) {
    let active = false;
    let recognition = null;
    let restartTimer = null;
    let interimTimer = null;
    let processedIndex = 0;
    const executedInterimByIndex = new Map();

    function clearRestart() {
        if (restartTimer) {
            clearTimeout(restartTimer);
            restartTimer = null;
        }
    }

    function clearInterimTimer() {
        if (interimTimer) {
            clearTimeout(interimTimer);
            interimTimer = null;
        }
    }

    function stop(reason = 'user') {
        active = false;
        clearRestart();
        clearInterimTimer();
        executedInterimByIndex.clear();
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

    function scheduleInterimExecution(resultIndex, text, instance) {
        clearInterimTimer();
        const ctx = getContext ? getContext() : {};
        if (ctx.isFillBlank && !ctx.isConfirmed) {
            const check = parseVoiceCommand(text, ctx);
            if (!check || check.quality !== 'exact') return;
        }
        const already = executedInterimByIndex.get(resultIndex);
        let candidateText = text;
        if (already) {
            if (text === already) return;
            if (text.startsWith(already)) candidateText = text.slice(already.length).trim();
            else return;
        }
        if (!candidateText) return;
        const parsed = parseVoiceCommand(candidateText, ctx);
        if (!parsed) return;
        // Fast-trigger on exact commands, or fuzzy next/confirm so "下一題" / "確認" feel instant even with slight ASR drift.
        const allowInterim = parsed.quality === 'exact' || parsed.actions.every(a => a.type === 'next' || a.type === 'confirm');
        if (!allowInterim) return;

        const delay = (ctx.isMultiSelect && !ctx.isConfirmed && parsed.actions.some(a => a.type === 'option'))
            ? multiSelectDebounceMs
            : interimDebounceMs;

        interimTimer = setTimeout(() => {
            interimTimer = null;
            if (!active || recognition !== instance) return;
            const liveCtx = getContext ? getContext() : {};
            const liveParsed = parseVoiceCommand(candidateText, liveCtx);
            if (!liveParsed) return;
            const liveAllow = liveParsed.quality === 'exact' || liveParsed.actions.every(a => a.type === 'next' || a.type === 'confirm');
            if (!liveAllow) return;
            executedInterimByIndex.set(resultIndex, text);
            onTranscript?.({ isFinal: true, transcript: candidateText, matched: true, actions: liveParsed.actions });
            onActions?.(liveParsed.actions, { ...liveParsed, transcript: candidateText });
        }, delay);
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
        executedInterimByIndex.clear();
        clearInterimTimer();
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
            let latestInterimIndex = -1;
            const startIdx = Math.max(processedIndex, event.resultIndex || 0);
            for (let i = startIdx; i < results.length; i++) {
                const res = results[i];
                if (!res || !res.length) continue;
                if (res.isFinal) {
                    clearInterimTimer();
                    processedIndex = i + 1;
                    const already = executedInterimByIndex.get(i);
                    executedInterimByIndex.delete(i);

                    const alternatives = [];
                    for (let j = 0; j < res.length; j++) {
                        if (res[j]?.transcript) alternatives.push(res[j].transcript.trim());
                    }
                    const rawPrimary = alternatives[0] || '';
                    if (already) {
                        const normAlready = normalizeTranscript(already);
                        if (alternatives.some(a => normalizeTranscript(a) === normAlready)) {
                            continue;
                        }
                        if (rawPrimary.startsWith(already)) {
                            const suffix = rawPrimary.slice(already.length).trim();
                            if (!suffix) continue;
                            const ctx = getContext ? getContext() : {};
                            const suffixMatch = pickBestVoiceCommand([suffix], ctx);
                            if (suffixMatch) {
                                onTranscript?.({ isFinal: true, transcript: suffixMatch.transcript, matched: true, actions: suffixMatch.actions });
                                onActions?.(suffixMatch.actions, suffixMatch);
                            }
                            continue;
                        }
                        continue;
                    }

                    const ctx = getContext ? getContext() : {};
                    const matched = pickBestVoiceCommand(alternatives, ctx);
                    if (matched) {
                        onTranscript?.({ isFinal: true, transcript: matched.transcript, matched: true, actions: matched.actions });
                        onActions?.(matched.actions, matched);
                    } else if (rawPrimary) {
                        onTranscript?.({ isFinal: true, transcript: rawPrimary, matched: false, actions: [] });
                    }
                } else {
                    const text = res[0]?.transcript?.trim();
                    if (text) {
                        latestInterim = text;
                        latestInterimIndex = i;
                    }
                }
            }

            if (latestInterim) {
                onTranscript?.({ isFinal: false, transcript: latestInterim, matched: false, actions: [] });
                scheduleInterimExecution(latestInterimIndex, latestInterim, instance);
            }
        };

        instance.onerror = (event) => {
            if (recognition !== instance) return;
            const code = event?.error || 'unknown';
            if (code === 'no-speech' || code === 'aborted') {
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
            clearInterimTimer();
            if (!active) return;
            clearRestart();
            restartTimer = setTimeout(() => {
                if (active) launch();
            }, 50);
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
