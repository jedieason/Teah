import assert from 'node:assert/strict';
import test from 'node:test';
import { pedestrian, advanceCrowd } from '../src/features/learning/village/crowd.js';
import { random } from '../src/features/learning/village/geometry.js';

test('two people approaching head-on can pass without crossing through each other', () => {
    const rng = random(34);
    const pair = [pedestrian(0, rng), pedestrian(1, rng)];
    for (const [i, p] of pair.entries()) {
        Object.assign(p, {
            x: i ? 1 : -1,
            z: 0,
            next: i,
            route: [
                [4, 0],
                [-4, 0]
            ],
            walking: 1
        });
    }
    for (let n = 0; n < 90; n++) {
        advanceCrowd(pair, { population: 2, bodies: 0, food: 0 }, n * 0.08, 0.08, true);
        const [a, b] = pair;
        assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 0.427);
    }
    assert.ok(pair[0].x > 1 && pair[1].x < -1);
});

test('market crowds stay separated during meals, falls, replay and paused frames', () => {
    const rng = random(274);
    const people = Array.from({ length: 80 }, (_, i) => pedestrian(i, rng));
    const obstacles = [
        { x: -2.36, z: 0, radius: 0.52 },
        { x: 3.14, z: 1.08, radius: 0.99 }
    ];
    let worst = 0;
    for (let n = 0; n < 360; n++) {
        const v = { population: 80, bodies: n < 80 || n >= 318 ? 0 : 16, food: n < 80 ? 150 : 0 };
        const count = advanceCrowd(people, v, n * 0.08, 0.08, n !== 150, obstacles);
        for (let i = 0; i < count; i++) {
            const a = people[i];
            for (let j = -obstacles.length; j < i; j++) {
                const b = j < 0 ? obstacles[-j - 1] : people[j];
                worst = Math.max(worst, a.radius + b.radius - Math.hypot(a.x - b.x, a.z - b.z));
            }
        }
    }
    assert.ok(worst < 0.004, 'maximum overlap ' + worst);
});

test('replaying into a blocked alley moves a wedged figure to open ground', () => {
    const rng = random(37);
    const people = Array.from({ length: 4 }, (_, i) => ({ ...pedestrian(i, rng), x: 0, z: 0 }));
    const walls = [-0.31, 0.31].map((x) => ({ x, z: 0, radius: 0.21 }));
    advanceCrowd(people, { population: 3, bodies: 1, food: 0 }, 0, 0, false, walls);
    for (const a of people)
        for (const b of [...people, ...walls]) {
            if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > a.radius + b.radius - 0.009);
        }
});
