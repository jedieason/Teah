import { DAY, summarize } from '../model.js';

export const MEAL = DAY / 2;
export const ARRIVAL = 45;
export const STAGES = [
    [0, '沙丘營地'],
    [80, '沙漠驛站'],
    [230, '沙丘市集'],
    [450, '穹頂聚落'],
    [740, '星港小鎮'],
    [1050, '雙日城'],
    [1500, '雙塔城'],
    [2050, '星港市集'],
    [2700, '沙海王城']
];
export const level = (count) => STAGES.findLastIndex(([threshold]) => count >= threshold);
export const SUBURBS = 12;
export const OUTER_WARDS = 12;
export function districtCount(count) {
    const surplus = Math.max(0, count - STAGES.at(-1)[0]);
    if (surplus < SUBURBS * 750) return Math.floor(surplus / 750);
    // The first ring adds individual homes. Larger milestones build entire blocks.
    const blocks = Math.floor(Math.log1p((surplus - SUBURBS * 750) / 6000) / Math.log(1.25));
    return SUBURBS + Math.min(OUTER_WARDS, blocks);
}

export const subjectOf = (event) => String(event.taxonomy?.subject || event.taxonomy?.topic || '未分類');
export const attemptsInOrder = (attempts, now) =>
    Object.values(attempts ?? {})
        .filter((e) => Number.isFinite(e?.submittedAt) && e.submittedAt > 0 && e.submittedAt <= now)
        .sort((a, b) => a.submittedAt - b.submittedAt);

// Always reconstruct from the attempt log. No village writes, timers or day buckets
// are persisted. A meal precisely on the boundary precedes that instant's answers.
export function villageFrames(events, cutoffs) {
    const deaths = [];
    const village = { food: 30, settlers: 6, lost: 0, missed: 0, count: 0, hit: 0, nextMeal: null, lastLoss: null };
    function consumeUntil(end) {
        if (village.nextMeal === null || village.nextMeal > end) return;
        const meals = Math.floor((end - village.nextMeal) / MEAL) + 1;
        const population = village.settlers - village.lost;
        const full = population ? Math.min(meals, Math.floor(village.food / population)) : 0;
        village.food -= full * population;
        if (full) village.missed = 0;
        for (let i = full; i < meals && village.lost < village.settlers; i++) {
            const hungry = village.settlers - village.lost - village.food;
            village.food = 0;
            if (++village.missed >= 2) {
                const count = Math.ceil(hungry / 5);
                village.lost += count;
                village.lastLoss = village.nextMeal + MEAL * i;
                deaths.push({ at: village.lastLoss, count });
            }
        }
        village.nextMeal += MEAL * meals;
    }
    return cutoffs.map((end) => {
        while (village.count < events.length && events[village.count].submittedAt <= end) {
            const e = events[village.count];
            consumeUntil(e.submittedAt);
            village.nextMeal ??= e.submittedAt + MEAL;
            village.food++;
            village.count++;
            if (e.isCorrect) village.hit++;
            if (village.settlers === village.lost) {
                village.missed = 0;
                village.settlers++;
            } else if (village.count % ARRIVAL === 0) village.settlers++;
        }
        consumeUntil(end);
        while (deaths.length && deaths[0].at <= end - 2 * DAY) deaths.shift();
        const bodies = Math.min(
            16,
            deaths.reduce((n, entry) => n + entry.count, 0)
        );
        return { ...village, at: end, population: village.settlers - village.lost, bodies };
    });
}

export function shiftDay(date, offset) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + offset);
    return +d;
}

export function calendar(events, now, length, offset = 0) {
    const start = shiftDay(now, 1 - length - offset);
    const dates = Array.from({ length }, (_, i) => shiftDay(start, i));
    const ends = dates.map((date) => Math.min(now, shiftDay(date, 1) - 1));
    const frames = villageFrames(events, ends);
    let cursor = events.findIndex((e) => e.submittedAt >= start);
    if (cursor < 0) cursor = events.length;
    const days = dates.map((date, i) => {
        const begin = cursor;
        while (cursor < events.length && events[cursor].submittedAt <= ends[i]) cursor++;
        return { date, village: frames[i], rows: events.slice(begin, cursor) };
    });
    return { days, hasEarlier: events.length > 0 && events[0].submittedAt < start };
}

export function countStreak(events, end, subject = null) {
    let day = shiftDay(end, 0);
    let streak = 0;
    for (let i = events.length - 1; i >= 0; i--) {
        const e = events[i];
        if (e.submittedAt > end || (subject !== null && subjectOf(e) !== subject)) continue;
        const date = shiftDay(e.submittedAt, 0);
        if (!streak && date < day) day = shiftDay(day, -1);
        if (date > day) continue;
        if (date < day) break;
        streak++;
        day = shiftDay(day, -1);
    }
    return streak;
}

export function groupedRows(rows, sessions = false) {
    const groups = new Map();
    for (const e of rows) {
        const key = sessions ? e.sessionId || e.eventId || e : subjectOf(e);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(e);
    }
    return Array.from(groups.values(), (entries) => {
        const latest = entries.at(-1);
        const subject = subjectOf(latest);
        return {
            ...summarize(entries),
            subject: entries.some((e) => subjectOf(e) !== subject) ? '多科' : subject,
            at: latest.submittedAt,
            mode: latest.mode === 'exam' ? '考試' : '學習',
            hit: entries.reduce((n, e) => n + Number(!!e.isCorrect), 0)
        };
    }).sort((a, b) => (sessions ? b.at - a.at : b.count - a.count));
}
