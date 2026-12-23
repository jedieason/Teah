import * as T from '../../../vendor/three/three.module.min.js';
import { V, tau } from './geometry.js';
import { workshop } from './sandstone.js';
import { STAGES, SUBURBS, OUTER_WARDS } from './history.js';
const { sin, cos, PI } = Math;
const ochre = '#edb37d',
    clay = '#d29872',
    cream = '#f4c896',
    bone = '#ffe1af',
    rust = '#a54d32',
    dark = '#573633',
    iron = '#655052',
    steel = '#938078',
    gold = '#fbac46',
    bulb = '#ffdb73',
    red = '#df6241',
    blue = '#8295b0';

export const granary = V(2.57, 0.58, 2.37);
export function district(scene, r, stage, shapes, materials, lights) {
    const group = new T.Group();
    const { set, point, put, box, lit, ring, tube, shade, finish } = workshop(group, shapes, materials);
    const lamp = (x, y, z, d) => lights.push({ at: point(x, y, z), size: d, stage });
    const walls = (group.userData.walls = []);
    function obstacle(x, z, radius) {
        const here = point(x, 0, z);
        if (here.length() < 19) walls.push({ x: here.x, z: here.z, radius: here.distanceTo(point(x + radius, 0, z)) });
    }
    function shell(radius, h, tint = cream, shape = 'wall') {
        obstacle(0, 0, radius);
        shade(0, 0, radius * 3.25, radius * 3.25);
        put(shape, 0, 0, 0, radius, h, radius, tint, 0, 0, 0, 'sand');
        ring(0, h * 0.983, 0, 0.896 * radius, 0.061, cream);
    }
    function roof(radius, h, depth, tint, band) {
        ring(0, h + 0.038, 0, radius * 1.037, 0.102, band ? '#ae7955' : '#e2a06b');
        // Stone segments under the dome, with irregular joints and worn edges.
        const n = band ? 26 : 21;
        for (let j = 0; j < n; j++) {
            const a = (j * tau) / n,
                rad = radius * 1.031;
            const tint = j % 4 === 1 ? '#ba815b' : j % 3 === 1 ? '#d7986a' : '#e6a471';
            if (!band || j % 4 === 0)
                put(
                    'box',
                    rad * sin(a),
                    h + 0.053 + 0.008 * cos(5 * a),
                    rad * cos(a),
                    radius * (tau / n - 0.023),
                    0.065 + 0.019 * sin(a * 4),
                    0.023,
                    tint,
                    0,
                    a,
                    0.034 * sin(7 * a),
                    'sand'
                );
        }
        if (band) {
            for (let i = 0; i < 38; i++) {
                const a = (i * tau) / 38;
                if (i % 4 !== 1)
                    lit(1.049 * radius * sin(a), h + 0.046, 1.049 * radius * cos(a), radius * 0.096, 0.045, 0.023, i % 3 ? gold : bulb, a);
            }
        }
        put('dome', 0, h + 0.079, 0, radius, depth, radius, tint, 0, 0, 0, 'sand');
    }
    function entry(angle, radius, y, w, h, window = false) {
        const xx = sin(angle),
            zz = cos(angle),
            rad = radius * (window ? 0.938 : 0.978),
            sy = h / 2.52;
        const arch = (shape, distance, width, height, depth, c, kind = 'trim') =>
            put(shape, xx * distance, y, zz * distance, width, height, depth, c, 0, angle, 0, kind);
        const depth = window ? 0.13 : w > 0.5 ? 0.663 : 0.31;
        const mainGate = w > 0.5;
        const back = rad - depth + 0.073;
        arch('casing', rad + 0.123 - depth / 2, w * 1.354, sy * 1.166, depth, window ? clay : cream, 'sand');
        arch('casing', rad + 0.107 - depth / 2, w * 1.236, sy * 1.084, depth, window ? ochre : clay, 'sand');
        arch('door', window ? rad + 0.012 : mainGate ? 0.17 : back - 0.041, w * (mainGate ? 1.89 : 1.103), sy * 1.09, 0.095, dark);
        if (window) {
            arch('door', rad + 0.074, w * 0.76, sy * 0.91, 0.026, '#ffb636', 'light');
            const cross = (x, y0, width, height, col) =>
                box(xx * (rad + 0.093) + zz * x, y0, zz * (rad + 0.093) - xx * x, width, height, 0.026, col, 0, angle);
            cross(0, y + h * 0.447, 0.02, h * 0.907, iron);
            cross(0, y + h * 0.493, w * 1.64, 0.024, iron);
            cross(0, y + h * 0.18, w * 1.61, 0.02, dark);
            cross(0, y, w * 2.38, 0.058, clay);
            lamp(xx * (rad + 0.135), y + h * 0.48, zz * (rad + 0.135), w * 6.15);
        } else if (mainGate) {
            // A walk-in portico with a vaulted ceiling and a lit room beyond it.
            arch('casing', 0.799, w * 1.24, sy * 1.108, 1.224, '#976342', 'sand');
            box(0, 0.032, 1.165, 1.572, 0.064, 2.022, clay);
            box(0, 0.049, 2.053, 1.678, 0.061, 0.349, ochre);
            for (const d of [-1, 1]) {
                const x = 0.591 * d;
                box(x, 0.564, 1.445, 0.123, 1.124, 0.13, dark);
                for (const dy of [0.133, 0.862, 1.081]) box(x, dy, 1.451, 0.159, 0.067, 0.161, steel);
                box(d * 0.486, 0.352, 0.694, 0.228, 0.638, 0.392, '#76412a');
                crate(0.471 * d, 1.038, 0.256, 0.072);
                box(d * 0.51, 0.734, 1.151, 0.08, 0.09, 0.093, iron);
            }
            box(0.145, 0.733, 0.365, 0.476, 0.628, 0.157, iron);
            for (let i of [-1, 1]) for (let j of [-1, 1]) lit(0.145 + i * 0.097, 0.733 + j * 0.127, 0.462, 0.165, 0.214, 0.032, '#ffb22d');
            lamp(0.145, 0.744, 0.56, 1.034);
            box(-0.238, 0.296, 0.612, 0.579, 0.555, 0.381, '#80452e');
            box(-0.238, 0.578, 0.611, 0.634, 0.069, 0.432, clay);
            tube(-0.356, 0.709, 0.72, 0.062, 0.172, steel);
            lit(-0.356, 0.801, 0.726, 0.101, 0.082, 0.106, gold);
        } else {
            arch('door', back + 0.046, w * 0.941, sy * 0.98, 0.064, '#693a2b');
            for (let i = -2; i <= 2; i++) {
                const u = i * 0.321 * w;
                const hh = h * (i === 0 ? 0.86 : 0.76);
                box(
                    xx * (back + 0.087) + zz * u,
                    y + hh * 0.5,
                    zz * (back + 0.087) - xx * u,
                    w * 0.298,
                    hh,
                    0.023,
                    i % 2 ? '#704032' : '#88503a',
                    0,
                    angle
                );
            }
            // A narrow, recessed transom above the split doors.
            box(xx * (back + 0.112), y + h * 0.668, zz * (back + 0.112), w * 0.944, h * 0.154, 0.039, dark, 0, angle);
            for (let j = -1; j <= 1; j++) {
                const u = w * 0.27 * j;
                lit(xx * (back + 0.135) + zz * u, y + h * 0.67, zz * (back + 0.135) - xx * u, w * 0.206, h * 0.104, 0.02, bulb, angle);
            }
            lamp(xx * (back + 0.182), y + h * 0.67, zz * (back + 0.182), w * 1.92);
            for (const side of [-1, 1]) {
                const u = w * 0.175 * side;
                box(xx * (back + 0.118) + zz * u, y + h * 0.381, zz * (back + 0.118) - xx * u, 0.03, h * 0.119, 0.038, iron, 0, angle);
            }
            box(xx * (rad + 0.139), y + 0.048, zz * (rad + 0.139), 2.62 * w, 0.088, 0.56, clay, 0, angle);
            box(xx * (rad + 0.275), y + 0.027, zz * (rad + 0.275), 2.98 * w, 0.057, 0.55, ochre, 0, angle);
            for (let d of [-1, 1]) {
                const u = w * 1.53 * d;
                const x = xx * rad + zz * u,
                    z = zz * rad - xx * u;
                box(x, y + h * 0.703, z, 0.101, 0.193, 0.113, iron, 0, angle);
                lit(x + xx * 0.061, y + h * 0.718, z + zz * 0.061, 0.081, 0.127, 0.052, bulb, angle);
                lamp(x + xx * 0.127, y + h * 0.71, z + zz * 0.127, 0.87);
            }
        }
    }
    function tank(x, z, size) {
        obstacle(x, z, 0.203 * size);
        tube(x, 0.37 * size, z, 0.219 * size, 0.735 * size, steel);
        for (let i of [0.084, 0.59, 0.735]) tube(x, i * size, z, 0.237 * size, 0.038 * size, iron);
        tube(x, 0.812 * size, z, 0.085 * size, 0.172 * size, dark);
    }
    function mast(x, z, size, y = 0) {
        if (y === 0) obstacle(x, z, 0.225 * size);
        const part = (radius, height, offset, tint) => tube(x, y + size * offset, z, radius * size, height * size, tint);
        part(0.22, 0.95, 0.47, clay);
        part(0.18, 0.62, 1.18, steel);
        for (const j of [0.095, 0.77, 0.97, 1.43]) part(0.225, 0.076, j, iron);
        part(0.126, 0.46, 1.65, iron);
        part(0.073, 0.32, 1.963, steel);
        part(0.026, 1.23, 2.52, dark);
        part(0.04, 0.19, 2.72, steel);
        part(0.032, 0.19, 3.15, clay);
        tube(x - 0.129 * size, y + 1.89 * size, z, 0.025 * size, 1.29 * size, dark);
        box(x - 0.065 * size, y + 1.97 * size, z, 0.19 * size, 0.063 * size, 0.068 * size, iron);
        lit(x, y + 1.26 * size, z + 0.18 * size, 0.137 * size, 0.048 * size, 0.025 * size, '#ffc571');
    }
    function tower(x, z, s = 1) {
        set(x, z, 0, s);
        shell(0.494, 1.42, ochre);
        roof(0.422, 1.46, 0.31, cream, false);
        entry(0, 0.494, 0.39, 0.093, 0.392, true);
        ring(0, 1.17, 0, 0.491, 0.097, steel);
        mast(0, 0, 0.77, 1.53);
        tank(-0.475, -0.04, 0.61);
    }
    function dish(x, y, z, scale) {
        tube(x, y + 0.216 * scale, z, 0.059 * scale, 0.55 * scale, iron);
        tube(x - 0.137 * scale, y + 0.57 * scale, z, 0.039 * scale, 0.52 * scale, dark, 0, 0, 0.62);
        put('saucer', x - 0.336 * scale, y + 0.77 * scale, z, 0.46 * scale, 0.148 * scale, 0.46 * scale, steel, 0.36, 0, 0.56);
        put('saucer', x - 0.344 * scale, y + 0.793 * scale, z, 0.443 * scale, 0.11 * scale, 0.443 * scale, iron, 0.36, 0, 0.56);
        tube(x - 0.435 * scale, y + 0.893 * scale, z + 0.05 * scale, 0.018 * scale, 0.422 * scale, iron, 0.36, 0, 0.56);
    }
    function jug(x, z, s, c) {
        obstacle(x, z, 0.225 * s);
        shade(x, z, s * 0.96, s * 0.81);
        put('jug', x, 0.004, z, s, s, s, c, 0, 0, 0, 'sand');
        tube(x, 0.67 * s, z, 0.139 * s, 0.067 * s, ochre);
        tube(x, 0.709 * s, z, 0.096 * s, 0.014 * s, dark);
        tube(x, 0.418 * s, z, 0.245 * s, 0.043 * s, clay);
    }
    function crate(x, z, size, y = 0) {
        if (!y) obstacle(x, z, size * 0.53);
        const h = y + 0.42 * size;
        box(x, h, z, size, size * 0.84, size, '#9e6747');
        box(x, h, z + size * 0.505, size * 0.76, size * 0.596, size * 0.042, '#704535');
        for (const dy of [-1, 1]) box(x, h + dy * size * 0.36, z, size * 1.08, 0.11 * size, size * 1.075, clay);
        box(x, h, z + 0.54 * size, size * 0.788, size * 0.074, 0.055 * size, '#bc8356', 0, 0, 0.57);
    }
    function shelter(x, z, w, d, h, col, striped = false) {
        const n = striped ? 7 : 1;
        if (!striped) put('tent', x, h, z + d * 0.5, w, 1, d, col);
        else
            for (let j = 0; j < n; j++) {
                const c = j % 2 ? bone : col,
                    u = x + w * ((j + 0.5) / n - 0.5);
                put('stripe', u, h, z + d * 0.5, w / n, 1, d, c);
                put('valance', u, h - 0.311, z + d, w / n, 0.146, 1, c);
            }
        for (let dx of [-1, 1]) {
            tube(x + dx * w * 0.497, (h - 0.15) * 0.5, z + d, 0.024, h - 0.15, '#7b4935');
            tube(x + dx * w * 0.497, h * 0.51, z, 0.026, h * 1.02, '#7b4935');
            const pole = x + dx * w * 0.497;
            obstacle(pole, z + d, 0.048);
            tube(pole, h - 0.16, z + d, 0.039, 0.072, steel);
            tube(pole, h - 0.125, z + d, 0.033, 0.026, ochre);
            tube(pole, 0.073, z + d, 0.058, 0.138, steel);
            for (let i = 0; i < 3; i++) tube(pole, h - 0.219 - i * 0.024, z + d, 0.031, 0.015, clay);
        }
        // Rope hem follows the downward curve of the cloth between posts.
        for (let j = 0; j < 12; j++) {
            const u = (j + 0.5) / 12 - 0.5;
            const drop = striped ? 0 : (1 - 4 * u * u) * 0.129;
            const slope = striped ? 0 : (1.032 * u) / w;
            tube(
                x + w * u,
                h - 0.24 - drop,
                z + d,
                0.009,
                (w / 12) * Math.hypot(1, slope) + 0.006,
                striped ? ochre : col,
                0,
                0,
                PI / 2 + Math.atan(slope)
            );
        }
        shade(x, z + d * 0.63, w * 1.31, d * 1.52);
    }
    function counter(x, z, w) {
        for (const u of [-1, 0, 1]) obstacle(x + u * (w * 0.5 - 0.17), z, 0.264);
        // Brass corner guards on the slatted market counter.
        for (const d of [-1, 1]) {
            box(x + w * 0.414 * d, 0.429, z + 0.285, 0.07, 0.122, 0.033, steel);
            for (const y of [0.403, 0.45]) tube(x + w * 0.414 * d, y, z + 0.308, 0.012, 0.017, gold, PI / 2);
        }
        box(x, 0.209, z, w, 0.405, 0.497, '#89543b');
        box(x, 0.41, z, w + 0.078, 0.064, 0.547, clay);
        for (let dx of [-1, 1]) box(x + dx * (w / 2 - 0.053), 0.214, z + 0.25, 0.084, 0.454, 0.072, dark);
        box(x, 0.478, z + 0.239, w, 0.094, 0.064, '#a6754d');
        for (let i = 0; i < 6; i++) box(x + (w * (i - 2.5)) / 7, 0.214, z + 0.251, w * 0.126, 0.293, 0.023, i % 3 ? '#aa6c47' : '#b47855');
        box(x, 0.213, z + 0.277, w * 0.193, 0.087, 0.049, iron);
        lit(x, 0.213, z + 0.306, w * 0.134, 0.027, 0.027, gold);
    }
    function fruits(x, z) {
        for (let j = 0; j < 24; j++)
            put(
                'shrub',
                x + (r() - 0.5) * 0.786,
                0.48 + 0.099 * r(),
                z + (r() - 0.5) * 0.324,
                0.083,
                0.083,
                0.078,
                j % 3 ? '#f7a732' : '#ffdc54',
                r(),
                r(),
                r(),
                'produce'
            );
    }
    function home(x, z, size, angle, style = 0) {
        set(x, z, angle, size);
        const tint = [cream, '#f0bf8e', '#ffd3a0', '#efb27c'][style % 4];
        const height = style === 3 ? 1.66 : 1.36;
        shell(1.16, height, tint, style === 3 ? 'tall' : 'cottage');
        roof(0.862, height, 0.715, tint, style === 3);
        entry(0, 1.16, 0, 0.256, 0.96);
        for (let a of [1.14, -1.11, 2.69]) entry(a, 1.16, 0.469, 0.137, 0.439, true);
        box(-0.164, height - 0.177, 1.054, 0.418, 0.156, 0.05, clay);
        for (let i = 0; i < 3; i++) {
            box(-0.29 + i * 0.13, height - 0.161, 1.065, 0.085, 0.123, 0.058, iron);
            for (let row of [0, 1, 2]) box(-0.29 + i * 0.13, height - 0.202 + row * 0.043, 1.094, 0.071, 0.011, 0.008, steel);
        }
        // Conduits, junction boxes and two ceramic vents on the blind wall.
        for (const x of [0.711, 0.787]) {
            tube(x, height * 0.427, -0.843, 0.027, height * 0.89, steel);
            box(x, height * 0.821, -0.862, 0.064, 0.091, 0.09, iron);
        }
        box(0.725, 0.387, -0.926, 0.215, 0.267, 0.108, steel, 0, -0.649);
        if (stage >= 6 && style !== 3) entry(-2.172, 1.16, 0.37, 0.122, 0.432, true);
        for (const a of stage >= 6 && style !== 3 ? [] : [-2.463, -2.16]) {
            put('disk', sin(a) * 1.063, height * 0.644, cos(a) * 1.063, 0.082, 0.119, 0.082, clay, PI / 2, a);
            tube(sin(a) * 1.119, height * 0.644, cos(a) * 1.119, 0.056, 0.054, dark, PI / 2, a);
        }
        // Weathered service plate, stone footings and a projecting drain.
        for (const side of [-1, 1]) {
            const a = 1.806 * side;
            const x = sin(a),
                z = cos(a);
            put('box', x * 1.067, height * 0.742, z * 1.067, 0.129, 0.208, 0.089, clay, 0, a, 0, 'sand');
            tube(x * 1.132, height * 0.799, z * 1.132, 0.05, 0.236, steel, PI / 2, a);
            for (let j = 0; j < 4; j++) {
                const b = side * (0.49 + j * 0.293);
                put('rock', sin(b) * 1.16, 0.029, cos(b) * 1.16, 0.144 + j * 0.015, 0.058 + 0.061 * cos(b), 0.12, ochre, 0, b, 0, 'sand');
            }
        }
        if (style === 2) shelter(0.277, 1.126, 1.21, 0.796, 1.311, red);
        if (style === 1) dish(0.56, height + 0.38, -0.15, 0.881);
        if (style !== 3) {
            tank(-1.09, 0.48, 0.832);
            crate(-0.86, 0.989, 0.37);
            crate(-1.18, 0.912, 0.27);
        }
        if (style !== 2) mast(0.83, -0.824, 0.591 + r() * 0.241);
    }
    function sign() {
        // Geometric light strips on a recessed enamel sign.
        box(0, 1.701, 1.892, 1.918, 0.416, 0.128, '#bc7d4e');
        box(0, 1.701, 1.978, 1.827, 0.35, 0.1, dark);
        for (const d of [-1, 1]) {
            box(0.951 * d, 1.705, 1.961, 0.058, 0.404, 0.095, clay);
            for (const y of [1.555, 1.823]) tube(0.945 * d, y, 2.012, 0.021, 0.032, gold, PI / 2);
        }
        for (let j = 0; j < 9; j++) {
            const x = (j - 4) * 0.173;
            put('box', x, 1.763, 2.037, 0.118, 0.029, 0.023, bulb, 0, 0, 0.19 * sin(j * 2), 'light');
            put('box', x + 0.024, 1.702, 2.037, 0.027, 0.137, 0.027, bulb, 0, 0, 0.61 * cos(4 * j), 'light');
            if (j % 3 !== 1) lit(x - 0.025, 1.642, 2.037, 0.101, 0.024, 0.028, gold);
            if (j % 2 === 0) lit(x - 0.044, 1.711, 2.037, 0.024, 0.106, 0.027, gold);
        }
        lamp(0, 1.71, 2.12, 1.62);
        put('disk', 0, 2.185, 1.432, 0.326, 0.158, 0.326, dark, PI / 2);
        put('disk', 0, 2.185, 1.513, 0.253, 0.073, 0.253, '#b9653c', PI / 2);
        for (const d of [-1, 1]) box(d * 0.074, 2.183, 1.562, 0.043, 0.216, 0.034, gold, 0, 0, d * 0.75);
    }
    function hall() {
        set(1.63, -4.24, -0.125);
        shell(1.89, 1.91, '#f9ce9a', 'hall');
        roof(1.471, 1.91, 0.941, '#f8cb98');
        entry(0, 1.89, 0, 0.681, 1.422);
        for (let a of [-1.09, 1.09, 1.68, -1.68, 2.71, -2.71]) entry(a, 1.89, 0.492, 0.168, 0.543, true);
        sign();
        for (let i of [-1, 1]) {
            shelter(1.74 * i, 1.248, 1.41, 1.016, 1.786, i === 1 ? red : blue);
            counter(1.725 * i, 1.929, 0.86);
            fruits(1.725 * i, 1.929);
            crate(2.193 * i, 2, 0.351);
            crate(2.217 * i, 1.975, 0.271, 0.296);
            crate(2.289 * i, 2.307, 0.241);
            tube(1.299 * i, 1.264, 2.13, 0.011, 0.388, iron);
            tube(1.299 * i, 1.069, 2.13, 0.076, 0.046, dark);
            lit(1.299 * i, 0.989, 2.13, 0.092, 0.137, 0.09, gold);
            tube(1.299 * i, 0.907, 2.13, 0.069, 0.038, iron);
            lamp(1.299 * i, 0.989, 2.186, 0.72);
        }
        mast(-1.816, -0.497, 1.447);
        tank(1.86, -0.24, 1.4);
    }
    function hangar() {
        set(-8.37, -6.89, 0.34, 1.144, 0.21);
        for (const side of [-1, 1]) for (let i = -2; i <= 2; i++) obstacle(side * 2.123, i * 0.768, 0.45);
        for (let j = -3; j <= 3; j++) obstacle(0.675 * j, -1.45, 0.39);
        obstacle(0, 1.31, 1.15);
        box(0, -0.199, 0, 5.24, 0.4, 4.97, ochre);
        shade(0, 0, 6.1, 4.92);
        put('vault', 0, 0, 0, 2.31, 1.967, 3.17, cream, 0, 0, 0, 'sand');
        put('portal', 0, 0, -1.46, 2.25, 1.916, 0.29, '#432c31');
        put('vault', 0, 0, 1.589, 2.21, 1.882, 0.208, ochre, 0, 0, 0, 'sand');
        put('vault', 0, 0, 1.425, 2.12, 1.81, 0.132, iron);
        for (let i = 0; i < 3; i++) {
            put('vault', 0, 0.018, -1.06 + 0.91 * i, 2.017, 1.738, 0.092, '#765950');
            for (const side of [-1, 1]) box(side * 1.836, 0.36, -1.06 + 0.91 * i, 0.21, 0.718, 0.175, steel);
        }
        for (let i of [-1, 0, 1]) {
            lit(i * 1.398, i ? 1.522 : 2.073, 1.492, 0.23, 0.065, 0.084, '#ffb137');
            lamp(i * 1.398, i ? 1.522 : 2.073, 1.541, 0.976);
        }
        box(0, 2.346, 1.719, 0.5, 0.179, 0.104, iron);
        for (let j = -1; j < 2; j++) box(j * 0.114, 2.344, 1.778, 0.054, 0.112, 0.027, steel);
        for (let side of [-1, 1]) {
            lit(side * 2.029, 0.852, 1.712, 0.109, 0.23, 0.083, gold);
            lamp(side * 2.029, 0.853, 1.807, 0.956);
        }
        mast(-2.54, 1.32, 1.061);
        mast(2.519, 1.21, 0.976);
        for (let i of [-1, 1]) crate(i * 1.92, 1.885, 0.331);
        // Parked, twin-engine courier with swept wings and landing feet.
        set(-8.076, -5.267, 1.071, 1.062, 0.216);
        shade(0, 0, 2.48, 3.24);
        put('ball', 0, 0.534, 0, 0.321, 0.238, 1.461, bone);
        put('ball', 0, 0.726, 0.206, 0.218, 0.148, 0.396, '#614e50');
        box(0, 0.663, 0.923, 0.139, 0.056, 0.718, rust);
        for (let d of [-1, 1]) box(d * 0.221, 0.527, 0.627, 0.047, 0.062, 0.962, rust, 0, -d * 0.144);
        for (let i of [-1, 1]) {
            box(i * 0.647, 0.484, -0.155, 1.056, 0.074, 0.478, bone, 0, i * 0.324);
            box(i * 0.921, 0.512, -0.259, 0.132, 0.092, 0.474, rust, 0, i * 0.324);
            tube(i * 0.672, 0.546, -0.34, 0.159, 0.837, steel, PI / 2);
            tube(i * 0.672, 0.546, 0.083, 0.125, 0.04, dark, PI / 2);
            tube(i * 0.672, 0.546, 0.115, 0.076, 0.032, iron, PI / 2);
            tube(i * 1.122, 0.476, 0.011, 0.034, 1.158, iron, PI / 2);
            box(i * 0.722, 0.697, -0.532, 0.064, 0.419, 0.276, rust, -0.34);
            tube(i * 0.462, 0.233, -0.443, 0.039, 0.421, iron);
            box(i * 0.462, 0.046, -0.443, 0.14, 0.071, 0.247, dark);
        }
        tube(0, 0.219, 0.908, 0.038, 0.395, iron);
    }
    if (stage === 0) {
        home(-3.538, -1.91, 0.941, 0.371, 1);
        home(3.139, 1.086, 0.822, -0.815, 0);
        set(0, 0);
        shelter(2.45, 1.94, 1.894, 0.926, 1.538, '#a093ac');
        counter(2.57, 2.37, 1.13);
        crate(1.686, 2.576, 0.353);
        jug(1.759, 2.971, 0.527, '#ae5630');
        jug(3.031, 2.891, 0.43, ochre);
        mast(3.893, 1.966, 0.754);
        crate(3.416, 2.526, 0.321);
        crate(3.406, 2.526, 0.248, 0.273);
        tank(3.741, 2.49, 0.645);
        set(-3.53, -1.908, 0.371);
        mast(-1.16, -0.112, 0.944);
        tank(-1.354, 0.382, 0.715);
        crate(0.998, 0.97, 0.374);
        crate(0.931, 0.997, 0.229, 0.32);
    }
    if (stage === 1) {
        home(-4.315, 2.106, 1.052, 0.557, 0);
        set(-4.315, 2.106, 0.557);
        shelter(0.6, 1.111, 1.38, 0.816, 1.45, red);
        counter(0.79, 1.644, 0.9);
        fruits(0.79, 1.644);
        mast(-1.284, 0.649, 0.811);
    }
    if (stage === 2) {
        home(-2.533, -5.28, 1.29, 0.225, 0);
        home(5.788, -1.324, 1.198, -0.389, 3);
        set(-2.365, -0.523, 0.186);
        shelter(0, 0, 1.722, 1.061, 1.483, '#db5a34', true);
        counter(0, 0.628, 1.262);
        fruits(0, 0.628);
        crate(-0.784, 0.886, 0.351);
        jug(0.669, 1.188, 0.646, '#a94827');
        jug(0.384, 1.264, 0.439, clay);
        shelter(0.479, -3.216, 2.366, 1.127, 1.8, red);
        tower(6.807, -3.756, 1.27);
    }
    if (stage === 3) {
        hall();
        home(-9.567, -0.348, 1.04, 0.711, 2);
        home(5.762, 2.94, 1.237, -0.569, 2);
    }
    if (stage === 4) {
        hangar();
        home(3.141, -7.396, 1.687, -0.256, 3);
        home(5.603, -6.226, 1.083, -0.494, 0);
        home(-0.404, -7.28, 0.92, 0.017, 0);
        tower(-0.497, -6.023, 1.212);
    }
    if (stage === 5) {
        home(-2.524, 5.27, 0.953, 0.519, 0);
        home(7.653, 5.153, 1.503, -1.23, 3);
        home(8.91, -0.841, 1.267, -0.235, 1);
        tower(4.685, 5.18, 0.928);
        tower(-9.741, -3.476, 0.82);
        set(4.24, -1.49, -0.32);
        tube(0, 1.572, 0, 0.038, 3.147, dark);
        tube(0.398, 3.059, 0, 0.053, 1.026, iron, 0, 0, PI / 2);
        put('banner', 0.411, 2.265, 0.021, 0.791, 1.524, 0.051, rust);
        tube(0.41, 2.317, 0.086, 0.215, 0.043, ochre, PI / 2);
        tube(0.41, 2.387, 0.115, 0.167, 0.044, rust, PI / 2);
        for (let i of [-1, 1]) box(0.41 + i * 0.053, 2.352, 0.142, 0.047, 0.155, 0.037, gold, 0, 0, i * 0.52);
    }
    if (stage === 6) {
        home(-6.861, 5.481, 1.332, 1.6, 3);
        tower(-4.986, 6.598, 0.86);
        home(9.479, 2.39, 1.01, -1.046, 0);
    }
    if (stage === 7) {
        home(-9.43, 2.881, 1.139, 1.847, 1);
        home(8.745, -5.29, 1.095, -0.478, 3);
        tower(7.25, -7.012, 1.721);
    }
    if (stage === 8) {
        home(-4.621, 8.382, 1.15, 2.424, 1);
        home(4.611, 8.498, 1.141, -2.571, 0);
        tower(-2.497, 8.041, 1.112);
        tower(2.51, 8.306, 1.06);
    }
    if (stage >= STAGES.length) {
        const index = stage - STAGES.length;
        const outer = index >= SUBURBS;
        // Offset the lots bordering the hangar to leave its landing apron clear.
        const lot = (index * 5) % OUTER_WARDS;
        const clearance = outer ? 0 : lot === 7 ? -0.238 : lot === 8 ? 0.087 : 0;
        const a = (tau * lot) / OUTER_WARDS + 0.239 + clearance;
        const rad = outer ? 15.76 : 12.55;
        const x = rad * sin(a),
            z = rad * cos(a);
        home(x, z, 0.947, PI + a, index % 4);
        if (outer) {
            home(x + 2.25 * cos(a), z - 2.25 * sin(a), 0.921, PI + a, 1);
            tower(x - 1.41 * cos(a), z + 1.41 * sin(a), 1.1);
        }
    }
    finish();
    scene.add(group);
    return group;
}
