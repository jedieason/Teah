const { sin, cos, hypot, max, min } = Math;
export const eyeHeight = 0.544;
const boundary = 17.24;

export function walker() {
    return { x: 0, z: 4.65, y: 0, vy: 0, radius: 0.185, yaw: 0, facing: 0, pitch: 0.024, stride: 0, pace: 0, grounded: true };
}

function slide(p, obstacle) {
    const dx = p.x - obstacle.x,
        dz = p.z - obstacle.z;
    const limit = p.radius + obstacle.radius;
    if (dx * dx + dz * dz >= limit * limit) return false;
    const length = hypot(dx, dz);
    p.x = obstacle.x + (length ? dx / length : 1) * limit;
    p.z = obstacle.z + (length ? dz / length : 0) * limit;
    return true;
}

export function move(p, input, dt, walls, people, count) {
    const length = max(1, hypot(input.forward, input.side));
    const speed = (input.fast ? 2.67 : 1.574) / length;
    const dx = (input.forward * sin(p.yaw) + input.side * cos(p.yaw)) * speed;
    const dz = (-input.forward * cos(p.yaw) + input.side * sin(p.yaw)) * speed;
    // Locomotion follows the camera, but turning the body never steers the camera.
    if (input.forward || input.side) {
        const target = p.yaw + Math.atan2(input.side, input.forward);
        const delta = target - p.facing;
        p.facing += Math.atan2(sin(delta), cos(delta)) * (1 - Math.exp(-dt * 21));
    }
    if (input.jump && p.grounded) {
        p.vy = 3.87;
        p.grounded = false;
    }
    input.jump = false;
    const steps = max(1, Math.ceil(dt / 0.012));
    const delta = dt / steps,
        oldX = p.x,
        oldZ = p.z;
    for (let i = 0; i < steps; i++) {
        p.vy -= 9.81 * delta;
        p.y += p.vy * delta;
        if (p.y <= 0) {
            p.y = 0;
            p.vy = 0;
            p.grounded = true;
        }
        p.x += dx * delta;
        p.z += dz * delta;
        // Small substeps and tangential sliding keep the avatar outside people and walls, even running diagonally.
        for (let pass = 0; pass < 6; pass++) {
            let hit = false;
            for (const wall of walls) if (slide(p, wall)) hit = true;
            for (let j = 0; j < count; j++) if (slide(p, people[j])) hit = true;
            const r = hypot(p.x, p.z);
            if (r > boundary) {
                p.x *= boundary / r;
                p.z *= boundary / r;
                hit = true;
            }
            if (!hit) break;
        }
    }
    const travel = hypot(p.x - oldX, p.z - oldZ);
    p.pace = min(1, travel / max(0.001, dt * 1.44));
    if (p.grounded) p.stride += travel * 11;
}

// Shorten the boom when a building stands behind the player.
export function boom(p, walls, desired) {
    const x = -sin(p.yaw),
        z = cos(p.yaw);
    let distance = desired;
    for (const w of walls) {
        const dx = w.x - p.x,
            dz = w.z - p.z;
        const along = x * dx + z * dz;
        if (along <= 0) continue;
        const side = dz * x - dx * z;
        const radius = w.radius + 0.1;
        if (Math.abs(side) < radius) distance = min(distance, max(0.035, along - Math.sqrt(radius ** 2 - side * side)));
    }
    return distance;
}

export function look(player, dx, dy) {
    player.yaw += dx * 4.15;
    player.pitch = max(-1.23, min(1.18, player.pitch - dy * 2.1));
}
