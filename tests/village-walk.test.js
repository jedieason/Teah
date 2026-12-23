import test from 'node:test';
import assert from 'node:assert/strict';
import { pedestrian, advanceCrowd } from '../src/features/learning/village/crowd.js';
import { random } from '../src/features/learning/village/geometry.js';
import { explorer } from '../src/features/learning/village/explorer.js';
import { Scene, PerspectiveCamera, MeshBasicMaterial } from '../src/vendor/three/three.module.min.js';
import { boom, look, move, walker } from '../src/features/learning/village/walk.js';

const input = (values = {}) => ({ forward: 0, side: 0, ...values });

test('walking follows the heading, diagonal speed is capped, running is faster', () => {
    const start = walker(),
        straight = walker(),
        diagonal = walker(),
        runner = walker();
    move(straight, input({ forward: 1 }), 1, [], [], 0);
    move(diagonal, input({ forward: 1, side: 1 }), 1, [], [], 0);
    const distance = start.z - straight.z;
    assert.ok(distance > 1);
    assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.z - start.z) - distance) < 1e-8);
    look(runner, Math.PI / 2 / 4.15, 1);
    move(runner, input({ forward: 1, fast: true }), 1, [], [], 0);
    assert.ok(runner.x > distance && Math.abs(runner.z - start.z) < 1e-8);
    assert.ok(Math.abs(runner.pitch) < Math.PI / 2);
});

test('jump takes off once, travels in the air, lands and can be repeated', () => {
    const player = walker(),
        controls = input({ jump: true, forward: 1 });
    move(player, controls, 0.39, [], [], 0);
    assert.equal(controls.jump, false);
    assert.ok(!player.grounded && player.y > 0.7 && player.y < 0.8);
    assert.ok(player.z < walker().z);
    controls.jump = true;
    move(player, controls, 0.08, [], [], 0);
    assert.ok(player.vy < 0);
    move(player, controls, 0.4, [], [], 0);
    assert.ok(player.grounded && player.y === 0 && player.vy === 0);
    controls.jump = true;
    move(player, controls, 0.08, [], [], 0);
    assert.ok(player.y > 0);
});

test('a sprinting player cannot jump through a wall or resident, hidden villagers are ignored', () => {
    const obstacle = { x: 0, z: 3.6, radius: 0.214 };
    for (const wall of [true, false]) {
        const player = walker();
        const controls = input({ forward: 1, fast: true, jump: true });
        move(player, controls, 1, wall ? [obstacle] : [], [obstacle], wall ? 0 : 1);
        assert.ok(Math.abs(player.z - obstacle.z - obstacle.radius - player.radius) < 1e-8);
    }
    const free = walker();
    move(free, input({ forward: 1 }), 1, [], [obstacle], 0);
    assert.ok(free.z < obstacle.z);
});

test('camera moves in before hitting a wall behind the avatar', () => {
    const player = walker();
    const wall = { x: 0, z: player.z + 1, radius: 0.4 };
    assert.ok(boom(player, [wall], 1.51) < 0.6);
    player.yaw = Math.PI;
    assert.equal(boom(player, [wall], 1.51), 1.51);
});

test('moving villagers keep clear of the player while sprinting through a busy market', () => {
    const rng = random(918),
        player = walker();
    const people = Array.from({ length: 64 }, (_, i) => pedestrian(i, rng));
    const village = { population: 64, bodies: 0, food: 90 };
    for (let i = 0; i < 180; i++) {
        const controls = input({ forward: 1, side: Math.sin(i * 0.23), fast: true, jump: i % 12 === 0 });
        if (i % 38 === 37) player.yaw += Math.PI;
        move(player, controls, 0.08, [], people, people.length);
        advanceCrowd(people, village, i * 0.08, 0.08, true, [player]);
        for (const p of people) {
            assert.ok(Math.hypot(p.x - player.x, p.z - player.z) >= player.radius + p.radius - 0.008);
        }
    }
});

test('switching perspective preserves position mid-jump and a wall lifts the chase camera', () => {
    const scene = new Scene();
    const actor = explorer(scene, { shade: new MeshBasicMaterial() });
    const camera = new PerspectiveCamera();
    actor.step(input({ jump: true, forward: 1 }), 0.22, [], [], 0);
    const snapshot = { ...actor.player };
    actor.view(camera, [], { third: true });
    const overShoulder = camera.position.clone();
    actor.view(camera, [], { third: false });
    assert.equal(camera.position.z, snapshot.z);
    assert.equal(camera.position.x, snapshot.x);
    assert.ok(camera.position.y > snapshot.y);
    assert.ok(overShoulder.z > camera.position.z);
    actor.view(camera, [{ x: snapshot.x, z: snapshot.z + 0.65, radius: 0.45 }], { third: true });
    assert.ok(camera.position.y > overShoulder.y);
    assert.ok(camera.position.z < snapshot.z + 0.2);
    assert.deepEqual(actor.player, snapshot);
});

test('the body faces left, right, diagonally and backwards without steering the camera', () => {
    const player = walker();
    player.yaw = 0.73;
    for (const [forward, side, direction] of [
        [0, -1, -0.5],
        [0, 1, 0.5],
        [1, 1, 0.25],
        [-1, 0, 1]
    ]) {
        for (let i = 0; i < 30; i++) move(player, input({ forward, side }), 0.02, [], [], 0);
        assert.ok(Math.cos(player.facing - player.yaw - direction * Math.PI) > 0.999);
        assert.equal(player.yaw, 0.73);
    }
    const stopped = player.facing;
    look(player, 0.45, 0.1);
    move(player, input(), 0.1, [], [], 0);
    assert.equal(player.facing, stopped);
});

test('third-person mouse look responds immediately when reversing at the vertical limit', () => {
    const actor = explorer(new Scene(), { shade: new MeshBasicMaterial() });
    const camera = new PerspectiveCamera();
    const draw = () => actor.view(camera, [], { third: true });
    draw();
    actor.look(0, 1);
    draw();
    const limit = camera.rotation.x;
    actor.look(0, -0.01);
    draw();
    assert.ok(camera.rotation.x < limit);
});
