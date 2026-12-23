const { hypot, min, max, sin, cos, atan2 } = Math;

// Positions persist between frames. Yielding to another pedestrian doesn't
// snap the walker back to a fixed point on the route.
const routes = [
    [
        [-3.021, 1.103],
        [-1.61, 1.026],
        [0.21, 0.235],
        [1.71, 1.287],
        [0.33, 2.072],
        [-1.231, 1.33]
    ],
    [
        [0.49, 4.93],
        [1.19, 3.073],
        [1.42, 1.873],
        [1.84, 0.43],
        [1.08, -1.608],
        [0.049, -0.652],
        [-0.115, 1.965]
    ],
    [
        [3.776, -0.86],
        [4.379, 0.395],
        [2.991, -0.186],
        [2.1, -1.315],
        [1.03, -1.51],
        [2.5, -0.5]
    ],
    [
        [-2.662, 2.19],
        [-1.312, 2.781],
        [0.874, 3.243],
        [-0.41, 1.421],
        [-2.921, 0.951]
    ],
    [
        [-6.885, 0.054],
        [-5.737, -0.836],
        [-4.912, 0.129],
        [-2.93, 0.68],
        [-3.34, 1.137],
        [-5.089, 0.576]
    ],
    [
        [-0.918, -3.586],
        [-0.611, -2.25],
        [0.332, 0.537],
        [-0.768, -0.529],
        [-1.213, -1.676]
    ],
    [
        [4.168, 1.746],
        [4.295, 0.943],
        [4.462, 0.256],
        [3.178, -0.127],
        [2.954, -0.185],
        [4.292, 0.511]
    ],
    [
        [-7.108, -2.455],
        [-5.118, -3.23],
        [-5.136, -2.553],
        [-5.135, -1.451],
        [-6.536, -0.611]
    ]
];

export function pedestrian(i, random) {
    const route = routes[(i * 5 + Math.floor(i / 8) * 3) % routes.length];
    const offset = random() * route.length;
    const start = Math.floor(offset),
        fraction = offset - start;
    const next = (start + 1) % route.length;
    const [x, z] = route[start],
        [u, w] = route[next];
    const d = random() * 0.36 - 0.18;
    return {
        i,
        route,
        next,
        x: x + (u - x) * fraction + d,
        z: z + (w - z) * fraction + d,
        vx: 0,
        vz: 0,
        angle: atan2(u - x, w - z),
        stride: i,
        walking: 0.77 + random() * 0.51,
        radius: 0.214,
        fall: 0,
        wait: 0
    };
}

function steer(p, people, count, dt) {
    const [x, z] = p.route[p.next];
    const dx = x - p.x,
        dz = z - p.z,
        distance = hypot(dx, dz);
    if (distance < 0.294 || p.wait > 2.7) {
        p.next = (p.next + 1) % p.route.length;
        p.wait = 0;
    }
    if (!p.speed) {
        p.vx = p.vz = 0;
        return;
    }
    const nx = dx / max(0.001, distance),
        nz = dz / max(0.001, distance);
    let forward = 1,
        sidestep = 0;
    for (let i = 0; i < count; i++) {
        const q = people[i];
        if (p === q) continue;
        const a = q.x - p.x,
            b = q.z - p.z;
        const along = a * nx + b * nz;
        if (along <= 0 || along > 1.05) continue;
        const cross = a * nz - b * nx;
        const width = p.radius + q.radius + 0.117;
        if (Math.abs(cross) >= width) continue;
        const urgency = (1 - along / 1.05) * (1 - Math.abs(cross) / width);
        // Head-on walkers both step to their own right.
        sidestep += (cross > 0.076 ? -1 : 1) * urgency * 2.26;
        forward = min(forward, max(0.06, 1 - urgency * 1.92));
    }
    const blend = 1 - Math.exp(-dt * 9);
    const scale = p.speed / max(1, hypot(forward, sidestep));
    p.vx += ((nx * forward + nz * sidestep) * scale - p.vx) * blend;
    p.vz += ((nz * forward - nx * sidestep) * scale - p.vz) * blend;
}

// Project overlapping footprints apart. Scenery and fallen bodies have
// priority over a walking person. Stop as soon as the contacts settle.
function constrain(people, count, walls) {
    for (let pass = 0; pass < 56; pass++) {
        let overlap = 0;
        for (let i = 0; i < count; i++) {
            const p = people[i];
            for (let j = -walls.length; j < i; j++) {
                const fixed = j < 0,
                    q = fixed ? walls[-j - 1] : people[j];
                const space = p.radius + q.radius;
                let dx = p.x - q.x,
                    dz = p.z - q.z;
                const sq = dx * dx + dz * dz;
                if (sq >= space * space) continue;
                const len = Math.sqrt(sq);
                const push = space - len + 0.00008;
                overlap = max(overlap, push);
                const share = fixed || (!p.dead && q.dead) ? 1 : p.dead && !q.dead ? 0 : 0.5;
                dx = len ? dx / len : 1;
                dz = len ? dz / len : 0;
                p.x += dx * push * share;
                p.z += dz * push * share;
                if (!fixed) {
                    q.x -= dx * push * (1 - share);
                    q.z -= dz * push * (1 - share);
                }
            }
        }
        if (overlap < 0.0002) return;
    }
    // A new group of villagers can appear inside the same narrow gap on
    // replay, or a fall may close the gap. Find nearby open ground when
    // pushing neighbours apart cannot resolve a wedged footprint.
    for (let i = count - 1; i >= 0; i--) {
        const p = people[i];
        if (clearAt(p, p.x, p.z, people, count, walls, 0.008)) continue;
        for (let k = 1; k <= 320; k++) {
            const radius = 0.088 * Math.sqrt(k);
            const x = p.x + radius * cos(k * 2.4),
                z = p.z + radius * sin(k * 2.4);
            if (!clearAt(p, x, z, people, count, walls, 0)) continue;
            p.x = x;
            p.z = z;
            break;
        }
    }
}

function clearAt(p, x, z, people, count, walls, slack) {
    for (let j = -walls.length; j < count; j++) {
        const q = j < 0 ? walls[-j - 1] : people[j];
        if (p === q) continue;
        const dx = x - q.x,
            dz = z - q.z;
        if (dx * dx + dz * dz < (p.radius + q.radius - slack) ** 2) return false;
    }
    return true;
}

export function advanceCrowd(people, v, t, dt, animate, walls = []) {
    const count = v.bodies + min(64, v.population);
    for (let i = 0; i < count; i++) {
        const p = people[i];
        p.dead = i < v.bodies;
        p.fall = p.dead ? min(1, p.fall + (animate ? dt * 2.84 : 1)) : 0;
        p.eating = !p.dead && v.food > 0 && (t + i * 1.31) % 14 < 1.8;
        p.speed = p.dead || p.eating ? 0 : p.walking * (v.missed && !v.food ? 0.15 : 0.568);
        p.radius = 0.214 + 0.126 * sin((p.fall * Math.PI) / 2);
        p.startX = p.x;
        p.startZ = p.z;
    }
    const steps = animate ? max(1, Math.ceil(dt / 0.04)) : 1,
        step = animate ? dt / steps : 0;
    for (let k = 0; k < steps; k++) {
        if (step) {
            for (let i = 0; i < count; i++) steer(people[i], people, count, step);
            for (let i = 0; i < count; i++) {
                const p = people[i];
                p.x += p.vx * step;
                p.z += p.vz * step;
            }
        }
        constrain(people, count, walls);
    }
    // Drive gait from travelled distance so that stopped villagers stop stepping.
    for (let i = 0; i < count; i++) {
        const p = people[i],
            dx = p.x - p.startX,
            dz = p.z - p.startZ;
        if (!step) continue;
        const travel = hypot(dx, dz);
        p.pace = p.speed ? min(1, travel / (0.52 * dt)) : 0;
        if (!p.speed) continue;
        p.stride += min(travel, 0.84 * dt) * 15.82;
        p.wait = travel < 0.18 * dt ? p.wait + dt : max(0, p.wait - dt * 0.52);
        if (travel < 0.038 * dt) continue;
        const turn = atan2(dx, dz) - p.angle;
        p.angle += atan2(sin(turn), cos(turn)) * min(1, dt * 10);
    }
    return count;
}
