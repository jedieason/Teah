import test from 'node:test';
import assert from 'node:assert/strict';
import {
    MEAL,
    attemptsInOrder,
    calendar,
    countStreak,
    districtCount,
    groupedRows,
    level,
    shiftDay,
    villageFrames
} from '../src/features/learning/village/history.js';

const t = +new Date(2026, 11, 23, 11, 25);
const event = (submittedAt, subject = '解剖', isCorrect = true) => ({
    submittedAt,
    taxonomy: { subject },
    isCorrect,
    responseTimeMs: 17000
});

test('both wrong and correct attempts add food, with no early decay or future events', () => {
    const attempts = { b: event(t + 1), a: event(t, '解剖', false), bad: {}, future: event(t + 100) };
    const events = attemptsInOrder(attempts, t + 2);
    const frames = villageFrames(events, [t - 1, t, t + 1, t + MEAL - 1, t + MEAL]);
    assert.deepEqual(
        frames.map((v) => v.food),
        [30, 31, 32, 32, 26]
    );
    assert.deepEqual(
        frames.map((v) => v.hit),
        [0, 0, 1, 1, 1]
    );
    assert.deepEqual(
        frames.map((v) => v.count),
        [0, 1, 2, 2, 2]
    );
    assert.equal(frames[0].nextMeal, null);
    assert.equal(frames[4].nextMeal, t + 2 * MEAL);
    assert.deepEqual(villageFrames(events, [t + MEAL])[0], frames.at(-1));
});

test('hunger needs two consecutive short meals, bodies fade and a deserted village can be repopulated', () => {
    const events = [event(t), event(t + 30 * MEAL, '生理', false)];
    const frames = villageFrames(
        events,
        [6, 7, 8, 11, 15, 30].map((i) => t + i * MEAL)
    );
    assert.deepEqual(
        frames.map((v) => v.population),
        [6, 4, 3, 0, 0, 1]
    );
    assert.deepEqual(
        frames.map((v) => v.food),
        [0, 0, 0, 0, 0, 1]
    );
    assert.deepEqual(
        frames.map((v) => v.bodies),
        [0, 2, 3, 4, 0, 0]
    );
    assert.equal(frames.at(-1).lost, 6);
    assert.equal(frames.at(-1).missed, 0);
    const resupply = [event(t), ...Array.from({ length: 6 }, () => event(t + MEAL * 6))];
    const [fed, missed] = villageFrames(resupply, [t + MEAL * 7, t + MEAL * 8]);
    assert.equal(fed.missed, 0);
    assert.equal(missed.missed, 1);
    assert.equal(missed.population, 6);
});

test('a new resident arrives at 45 answers and expansion survives hunger and interval changes', () => {
    const events = Array.from({ length: 3450 }, (_, i) => event(t + i));
    const [a, b, c, d] = villageFrames(events, [t + 43, t + 44, t + 3449, t + 120 * MEAL]);
    assert.equal(a.population, 6);
    assert.equal(b.population, 7);
    assert.equal(c.food, 3480);
    assert.equal(d.population, 0);
    assert.equal(level(c.count), level(d.count));
    assert.equal(districtCount(d.count), 1);
    assert.ok(districtCount(25000) > districtCount(12000));
    const now = t + 120 * MEAL;
    for (const length of [7, 14, 30]) {
        const { days, hasEarlier } = calendar(events, now, length);
        assert.equal(days.length, length);
        assert.equal(hasEarlier, true);
        assert.deepEqual(days.at(-1).village, d);
        assert.equal(days.at(-1).rows.length, 0);
    }
});

test('calendar pages are disjoint at local midnight and streaks include yesterday and earlier pages', () => {
    const events = Array.from({ length: 10 }, (_, i) => event(shiftDay(t, i - 10), i === 7 ? '生理' : '解剖'));
    const previous = calendar(events, t, 7, 7),
        current = calendar(events, t, 7);
    assert.equal(previous.days.flatMap((d) => d.rows).length, 4);
    assert.equal(current.days.flatMap((d) => d.rows).length, 6);
    assert.equal(previous.days.at(-1).village.count, 4);
    assert.equal(current.days.at(-1).village.count, 10);
    assert.equal(countStreak(events, t), 10);
    assert.equal(countStreak(events, t, '解剖'), 2);
    assert.equal(countStreak(events, t, '生理'), 0);
});

test('sessions count real session IDs and combine subjects without interpreting them as markup', () => {
    const rows = [
        { ...event(t, '<tag>'), sessionId: 's' },
        { ...event(t + 1, '生理', false), sessionId: 's' },
        { ...event(t + 2, '生理'), mode: 'exam' }
    ];
    const [a, b] = groupedRows(rows, true);
    assert.equal(a.mode, '考試');
    assert.equal(b.subject, '多科');
    assert.equal(b.accuracy, 50);
    assert.deepEqual(
        groupedRows(rows).map((g) => [g.subject, g.count]),
        [
            ['生理', 2],
            ['<tag>', 1]
        ]
    );
});
