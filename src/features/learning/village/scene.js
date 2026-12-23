import * as T from '../../../vendor/three/three.module.min.js';
import { V, tau, batch, random, glow } from './geometry.js';
import { level, districtCount, STAGES, SUBURBS, OUTER_WARDS } from './history.js';
const { sin, cos, PI, min, max, abs, hypot, floor } = Math;
const stream = (z) => -6.7 + 0.86 * sin(z * 0.64 + 0.6) + 0.34 * sin(z * 1.1);
const h = (x, z) => {
    let d = hypot(x, z);
    const hill = max(0, d - 14) * (0.1 + 0.075 * sin(x * 1.6) + 0.055 * sin(z * 1.33));
    return abs(x - stream(z)) < 0.8 ? -0.22 : hill;
};
const teal = '#27607e',
    blue = '#387797',
    red = '#bb4121',
    tile = '#e76029',
    dark = '#56301c',
    wood = '#875126',
    oak = '#ac7133',
    gold = '#f6b638',
    cream = '#ffe4a9',
    stone = '#b09773',
    white = '#fff3d5',
    iron = '#303a49';
function kit(group, r) {
    const plank = batch(group, new T.BoxGeometry());
    const round = batch(group, new T.CylinderGeometry(1, 1, 1, 12));
    const spire = batch(group, new T.ConeGeometry(1, 1, 12));
    const boulder = batch(group, new T.DodecahedronGeometry(1));
    const leaf = batch(group, new T.IcosahedronGeometry(1));
    const glowBox = batch(group, new T.BoxGeometry(), new T.MeshBasicMaterial(), false);
    const rot = [0, 0, 0];
    let base = V(),
        a = 0,
        k = 1;
    const set = (x = 0, z = 0, y = 0, angle = 0, size = 1) => {
        base = V(x, y, z);
        a = angle;
        k = size;
    };
    const local = (x, y, z) => V((x * cos(a) + z * sin(a)) * k, y * k, (z * cos(a) - x * sin(a)) * k).add(base);
    function thing(shape, x, y, z, w, height, d, c, rx = 0, rz = 0, ry = 0) {
        if (rx || rz) {
            const euler = new T.Euler().setFromQuaternion(
                new T.Quaternion().setFromAxisAngle(V(0, 1, 0), a + ry).multiply(new T.Quaternion().setFromEuler(new T.Euler(rx, 0, rz)))
            );
            rot[0] = euler.x;
            rot[1] = euler.y;
            rot[2] = euler.z;
        }
        shape(local(x, y, z), [w * k, height * k, d * k], c, rx || rz ? rot : a + ry);
    }
    const box = (...p) => thing(plank, ...p);
    const lamp = (...p) => thing(glowBox, ...p);
    const rod = (x, y, z, r, h, c) => thing(round, x, y, z, r, h, r, c);
    const cone = (x, y, z, r, h, c) => thing(spire, x, y, z, r, h, r, c);
    const rock = (x, y, z, w, h, d, c) => thing(boulder, x, y, z, w, h, d, c, r() * 0.43, r() * 0.31, r() * tau);
    const bush = (x, y, z, w, h, d, c) => thing(leaf, x, y, z, w, h, d, c, r() * 0.14, r() * 0.24, r() * tau);
    const finish = () => [plank, round, spire, boulder, leaf, glowBox].forEach((b) => b.finish());
    return { box, rod, cone, rock, bush, finish, set, lamp, local };
}
function wardCenter(i) {
    const a = (tau * ((i * 5) % OUTER_WARDS)) / OUTER_WARDS;
    return [12 * cos(a), 12 * sin(a)];
}
function landscape(group, r, total) {
    const clearings = Array.from({ length: max(0, districtCount(total) - SUBURBS) }, (_, i) => wardCenter(i));
    const geom = new T.PlaneGeometry(60, 60, 244, 218),
        p = geom.attributes.position;
    const rgb = [];
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
            z = -p.getY(i),
            e = abs(stream(z) - x),
            y = h(x, z);
        p.setXYZ(i, x, y - 0.004, z);
        const a = sin(x * 1.1 + z * 0.53) + sin(z * 2.3) + cos(x * 3 + z * 1.2);
        const c = new T.Color('#50923f').lerp(new T.Color('#c9d34b'), max(0, min(1, 0.41 + a * 0.105 + r() * 0.2)));
        if (e < 1.05) c.lerp(new T.Color('#bfa96c'), 0.82);
        if (hypot(x, z) > 9) c.lerp(new T.Color('#387847'), 0.33);
        rgb.push(...c.toArray());
    }
    geom.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
    geom.computeVertexNormals();
    const land = new T.Mesh(geom, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }));
    group.add(land);
    land.receiveShadow = true;
    const g = new T.PlaneGeometry(1, 1, 6, 240),
        a = g.attributes.position;
    for (let i = 0; i < a.count; i++) {
        let z = a.getY(i) * 60;
        a.setXYZ(i, stream(z) + a.getX(i) * 1.83, -0.059, z);
    }
    const water = new T.Mesh(g, new T.MeshLambertMaterial({ color: '#28b9b9', side: T.DoubleSide }));
    water.geometry.computeVertexNormals();
    water.receiveShadow = true;
    group.add(water);
    const foam = batch(group, new T.BoxGeometry(), new T.MeshBasicMaterial(), false);
    const { box, rod, cone, bush, rock, set, finish } = kit(group, r);
    const forest = ['#408443', '#388153', '#1c6856', '#2e774a', '#4b8e43', '#72a637'];
    const pick = (a) => a[floor(r() * a.length)];
    function tree(x, z, size) {
        set(x, z, h(x, z), r() * tau, size);
        rod(0, 0.48, 0, 0.113, 0.99, dark);
        const col = pick(forest);
        if (r() > 0.43) {
            for (let k = 0; k < 3; k++) {
                cone(0, 0.84 + k * 0.45, 0, 0.67 - k * 0.129, 1.19 - k * 0.085, k === 2 ? '#73ad3f' : col);
            }
        } else {
            const orange = r() > 0.85;
            for (let j = 0; j < 7; j++) {
                let a = (tau * j) / 7;
                bush(
                    cos(a) * 0.433,
                    1.21 + r() * 0.44,
                    sin(a) * 0.42,
                    0.55,
                    0.63,
                    0.5,
                    orange ? pick(['#f3ac28', '#e07424', '#f1b430']) : pick(forest)
                );
            }
            bush(0, 1.87, 0, 0.69, 0.66, 0.68, orange ? '#ffd043' : '#95c33b');
        }
    }
    for (let j = 0; j < 1080; j++) {
        let x = r() * 46 - 23,
            z = r() * 44 - 22;
        if (abs(x - stream(z)) < 1.13 || hypot(x, z) < 11.7 || abs(z) < 1.22 || abs(x) < 1.29) continue;
        if (clearings.some(([u, v]) => hypot(u - x, v - z) < 3.5)) continue;
        if (z > 4 && z < 12 && abs(x) < 11) continue;
        tree(x, z, 0.54 + r() * 0.88);
    }
    for (let [x, z, w] of [
        [-5.27, 2.46, 0.76],
        [-5.58, 3.64, 0.6],
        [-7.72, -2.7, 0.85],
        [-7.8, 2, 0.62],
        [-6.32, -5.33, 0.72],
        [-3.15, -5.46, 1.08],
        [-2.39, -5.88, 0.91],
        [3.66, -4.12, 0.89],
        [4.47, -4.45, 0.93],
        [6.61, 2.19, 1.09],
        [5.81, 2.79, 0.63],
        [6.52, -1.98, 0.84],
        [2.1, 4.65, 0.69],
        [-2.43, 4.4, 0.66],
        [7.85, 4.46, 1.1],
        [8.5, 4.68, 0.79],
        [-7.21, 4.28, 0.65],
        [0.94, -7.39, 1.32]
    ])
        tree(x, z, w);
    set();
    for (let i = 0; i < 270; i++) {
        const z = r() * 36 - 18,
            x = stream(z);
        for (let d of [-1, 1]) {
            let s = 0.076 + r() * 0.217;
            rock(x + d * (0.76 + r() * 0.25), 0.006, z, s, s * 0.68, s, pick(['#72736a', '#9d977d', '#c0b693', '#686757']));
            if (r() > 0.5) bush(x + d * (0.87 + r() * 0.29), 0.08, z, s, s, s, pick(forest));
        }
        foam(
            V(x + (r() - 0.5) * 1.3, -0.039, z),
            [0.018, 0.008, 0.07 + 0.24 * r()],
            pick(['#8cebd8', '#93e2d4', '#f5f3d4']),
            0.12 + cos(z * 0.7) * 0.4
        );
    }
    for (let i = 0; i < 2600; i++) {
        const x = r() * 23 - 11,
            z = r() * 18 - 9;
        if (abs(x - stream(z)) < 1 || abs(x) < 0.85 || abs(z) < 0.74 || hypot(x, z) < 1.9 || (abs(abs(z) - 3) < 0.4 && abs(x) < 3.1)) continue;
        const y = h(x, z),
            s = 0.019 + r() * 0.036;
        if (i % 5 === 0) bush(x, y + 0.044, z, s, s, s, pick(['#fffbd9', '#fc9e3c', '#ffcb23', '#fff7e9']));
        else cone(x, y + 0.021, z, s, 0.077 + r() * 0.092, pick(['#73ad31', '#adb931', '#81a922', '#579033']));
    }
    for (let x = -7.63; x < -4.87; x += 0.17)
        box(x, 0.11 + 0.19 * cos((x + 6.3) * 1.16), 0, 0.163, 0.118, 1.32, wood, 0, -0.21 * sin((x + 6.3) * 1.16));
    for (let d of [-1, 1]) {
        for (let x = -7.6; x < -4.88; x += 0.27) {
            const y = 0.11 + 0.19 * cos((x + 6.3) * 1.16);
            box(x, y + 0.12, d * 0.641, 0.1, 0.52, 0.093, dark);
            box(x + 0.13, y + 0.32, d * 0.641, 0.286, 0.079, 0.085, oak, 0, -0.21 * sin((x + 6.3) * 1.16));
        }
    }
    foam.finish();
    finish();
}
function path(group, r, stage) {
    const { box, rod, rock, finish } = kit(group, r);
    const sand = '#e6b768',
        edge = '#c89956';
    function strip(x, z, w, d) {
        box(x, 0.003, z, w, 0.018, d, sand);
        let n = Math.round(w * d * 14);
        for (let j = 0; j < n; j++) {
            const X = x + (r() - 0.5) * w,
                Z = z + (r() - 0.5) * d,
                k = r() * 0.099 + 0.033;
            rock(X, 0.012, Z, k, 0.012, k * 0.64, r() < 0.5 ? '#f2c981' : edge);
        }
        for (let side of [-1, 1]) {
            const horizontal = w > d,
                len = max(w, d);
            for (let j = -len / 2; j < len / 2; j += 0.09) {
                const x0 = x + (horizontal ? j : (side * w) / 2),
                    z0 = z + (horizontal ? (side * d) / 2 : j);
                rod(x0, 0.002, z0, r() * 0.14 + 0.043, 0.013, r() > 0.2 ? sand : edge);
            }
        }
    }
    if (stage === 0) {
        rod(0, 0.003, 0, 1.57, 0.02, sand);
        strip(-1.68, 0, 6.84, 1.23);
        strip(0, 0.39, 1.36, 6.4);
    }
    if (stage === 1) {
        strip(3.78, 0, 4.17, 1.23);
        strip(0, 4.9, 1.36, 3.59);
    }
    if (stage === 2) {
        strip(-2.64, -1.36, 0.84, 2.9);
        strip(0.1, 3, 5.83, 0.82);
    }
    if (stage === 3) {
        strip(2.98, -0.23, 0.84, 6.7);
        strip(-2.64, 1.55, 0.84, 3.13);
    }
    if (stage === 4) {
        strip(-8.75, 0, 2.71, 1.09);
        strip(6.87, 0, 2.33, 1.23);
    }
    if (stage === 5) strip(3.97, 3, 2.5, 0.82);
    if (stage === 6) {
        strip(5.6, -1, 0.84, 4.5);
    }
    finish();
}
function build(scene, r, stage, objects) {
    const group = new T.Group();
    scene.add(group);
    if (stage < STAGES.length) path(group, r, stage);
    const { box, cone, rod, rock, bush, finish, set, lamp, local } = kit(group, r);
    function windowAt(x, y, z, w = 0.27, height = 0.38) {
        box(x, y, z, w + 0.082, height + 0.09, 0.047, dark);
        lamp(x, y, z + 0.028, w, height, 0.031, '#ffcf62');
        box(x, y, z + 0.055, w, 0.029, 0.041, wood);
        box(x, y, z + 0.059, 0.032, height, 0.028, wood);
        box(x, y - height / 2 - 0.036, z + 0.058, w + 0.13, 0.07, 0.1, oak);
    }
    function roof(w, d, y, high, color) {
        for (let side of [-1, 1]) {
            let left = side * (w / 2 + 0.17),
                depth = d + 0.34;
            const angle = side * Math.atan(high / abs(left));
            const length = hypot(left, high);
            box(left * 0.5, y + high * 0.5, 0, length + 0.12, 0.135, depth, color, 0, -angle);
            for (let j = 1; j <= 6; j++) {
                let f = j / 6;
                box(left * f, y + high * (1 - f) + 0.073, 0, 0.063, 0.043, depth + 0.011, j % 3 === 0 ? dark : color, 0, -angle);
            }
            for (let face of [-1, 1]) box(left * 0.5, y + high * 0.5, face * depth * 0.5, length + 0.135, 0.138, 0.073, dark, 0, -angle);
        }
        box(0, y + high + 0.056, 0, 0.142, 0.141, d + 0.53, color);
        for (let i = 0; i < 12; i++) {
            let t = i / 12;
            box(0, y + high * t, 0, w * (1 - t), high / 12 + 0.018, d, cream);
        }
    }
    function house(x, z, size = 1, angle = 0, color = red, tall = false) {
        set(x, z, 0, angle, size);
        let w = 1.62,
            d = 1.43,
            H = tall ? 1.85 : 1.18;
        box(0, 0.17, 0, w + 0.076, 0.34, d + 0.079, stone);
        box(0, H * 0.5, 0, w, H, d, cream);
        for (let y of [0.18, H - 0.1, ...(tall ? [0.95] : [])]) box(0, y, 0, w + 0.078, 0.085, d + 0.076, wood);
        for (let side of [-1, 1]) {
            for (let f of [-1, 1]) box(w * 0.5 * side, H * 0.5, d * 0.5 * f, 0.097, H, 0.09, dark);
            box(w * 0.505 * side, H * 0.5, 0, 0.073, H, 0.077, wood);
            for (let j of [-1, 1]) {
                box(w * 0.508 * side, 0.66, 0.34 * j, 0.06, 0.45, 0.39, dark);
                lamp(w * 0.533 * side, 0.66, 0.34 * j, 0.022, 0.329, 0.266, '#ffbd44');
                box(w * 0.54 * side, 0.66, 0.34 * j, 0.032, 0.39, 0.042, wood);
            }
            box(0.38 * side, H + 0.28, 0.734, 0.064, 0.874, 0.06, wood, 0, -side * 0.77);
            windowAt(0.508 * side, 0.651, 0.728, 0.229, 0.32);
            if (tall) windowAt(0.416 * side, 1.41, 0.728);
            if (!tall)
                for (let j = 0; j < 6; j++) {
                    bush(side * (0.52 + r() * 0.41), 0.16, 0.93 + 0.18 * r(), 0.144, 0.146, 0.17, j % 2 ? '#649d39' : '#99b532');
                    rock(side * (0.55 + r() * 0.29), 0.29, 0.98, 0.064, 0.069, 0.06, j % 2 ? tile : '#f8ce3e');
                }
        }
        box(0, 0.406, 0.759, 0.49, 0.8, 0.089, dark);
        box(0, 0.402, 0.82, 0.341, 0.725, 0.078, wood);
        box(0, 0.721, 0.868, 0.346, 0.035, 0.023, dark);
        box(0.12, 0.417, 0.866, 0.052, 0.054, 0.039, gold);
        box(0, 0.09, 0.96, 0.582, 0.18, 0.32, stone);
        roof(w, d, H, 1, color);
        box(0, H + 0.4, 0.747, 0.084, 0.86, 0.072, wood);
        windowAt(0, H + 0.291, 0.762, 0.21, 0.236);
        box(0.539, H + 0.679, -0.34, 0.26, 0.97, 0.247, '#98614c');
        box(0.539, H + 1.16, -0.34, 0.34, 0.14, 0.328, '#6e4933');
        objects.chimneys.push([stage, local(0.54, H + 1.28, -0.34)]);
    }
    function flag(x, y, z) {
        rod(x, y + 0.53, z, 0.024, 1.11, dark);
        cone(x, y + 1.12, z, 0.052, 0.164, gold);
        for (let i = 0; i < 7; i++)
            box(x + 0.05 + i * 0.093, y + 0.88, z + 0.058 * sin(i), 0.1, 0.346 - 0.027 * i, 0.04, i === 2 ? gold : '#d8281d', 0, -0.12);
    }
    function tower(x, z, scale = 1, color = teal) {
        set(x, z, 0, 0, scale);
        rod(0, 1.27, 0, 0.588, 2.54, '#e3cc9e');
        for (let i of [0.184, 1.78, 2.44]) rod(0, i, 0, i > 2 ? 0.732 : 0.63, 0.157, '#9e8161');
        rod(0, 2.324, 0, 0.684, 0.48, cream);
        for (let j = 0; j < 10; j++) {
            const a = (tau * j) / 10;
            box(0.615 * cos(a), 2.55, 0.615 * sin(a), 0.231, 0.336, 0.256, stone, 0, 0, -a);
            if (j % 2 === 0) box(0.585 * cos(a), 1.39, 0.585 * sin(a), 0.081, 0.369, 0.132, dark, 0, 0, -a);
        }
        for (let j = 0; j < 5; j++) cone(0, 3.21 + j * 0.123, 0, 0.808 - j * 0.142, 1.28 - j * 0.162, j % 2 ? blue : color);
        rod(0, 3.99, 0, 0.083, 0.126, gold);
        flag(0, 3.9, 0);
    }
    function wall(x, z, n, a = 0) {
        set(x, z, 0, a);
        box(0, 0.729, 0, n, 1.46, 0.385, '#cdb588');
        box(0, 1.36, 0, n + 0.076, 0.153, 0.495, stone);
        for (let j = 0.11; j < n; j += 0.42) box(-n / 2 + j, 1.552, 0, 0.23, 0.27, 0.41, '#e9d3ae');
    }
    function fence(x, z, length, dir = 0) {
        set(x, z, 0, dir);
        for (let i = 0; i <= length; i += 0.47) box(i, 0.215, 0, 0.079, 0.442, 0.083, wood);
        for (let y of [0.16, 0.32]) box(length * 0.5, y, 0, length, 0.055, 0.073, oak);
    }
    function farm(x, z, w, d) {
        set(x, z);
        box(0, 0.03, 0, w, 0.11, d, '#b47c31');
        for (let dx = -w / 2 + 0.1; dx < w / 2; dx += 0.142) {
            for (let dz = -d / 2 + 0.096; dz < d / 2; dz += 0.134) {
                let y = 0.26 + 0.14 * r();
                box(dx, y * 0.5, dz, 0.081, y, 0.061, '#d69825');
                bush(dx, y, dz, 0.077, 0.17, 0.078, r() > 0.56 ? '#ffd348' : '#ffb62d');
            }
        }
        fence(x - w / 2, z + d / 2, w);
        fence(x - w / 2, z + d / 2, d, PI / 2);
    }
    function market(x, z, angle, c) {
        set(x, z, 0, angle);
        box(0, 0.351, 0, 1.68, 0.653, 0.77, wood);
        for (let i = -1; i <= 1; i++)
            for (let j = 0; j < 16; j++) {
                bush(
                    0.529 * i + r() * 0.34 - 0.17,
                    0.702 + 0.114 * r(),
                    0.48 * r() - 0.24,
                    0.084,
                    0.091,
                    0.083,
                    [tile, '#8ebc26', '#f8ca3c'][i + 1]
                );
            }
        for (let d of [-1, 1]) box(0.721 * d, 0.72, -0.245, 0.086, 1.43, 0.082, dark);
        for (let i = -4; i <= 4; i++) {
            box(i * 0.217, 1.29, 0.021, 0.219, 0.062, 1.161, i % 2 ? white : c, 0.26);
            box(i * 0.217, 1.063, 0.583, 0.219, 0.158, 0.061, i % 2 ? white : c);
        }
        for (let j = 0; j < 12; j++) box(-0.79 + 0.141 * j, 0.351, 0.396, 0.117, 0.65, 0.025, oak);
    }
    if (stage === 0) {
        house(-1.61, -1.6, 0.88, 0.19, red);
        set(0, 0);
        rod(0, 0.074, 0, 0.613, 0.146, stone);
        rod(0, 0.241, 0, 0.503, 0.299, '#b29873');
        rod(0, 0.377, 0, 0.405, 0.058, '#39aec4');
        for (let i = 0; i < 11; i++)
            box(0.456 * cos((i * tau) / 11), 0.412, 0.456 * sin((i * tau) / 11), 0.189, 0.126, 0.24, '#cfbaa2', 0, 0, (-i * tau) / 11);
        for (let d of [-1, 1]) box(0.427 * d, 0.813, 0, 0.079, 0.83, 0.087, wood);
        for (let d of [-1, 1]) box(0.307 * d, 1.29, 0, 0.747, 0.097, 0.89, red, 0, -d * 0.483);
        set(1.68, -1.63, 0, -0.18);
        box(0, 0.207, 0, 1.447, 0.417, 1.26, wood);
        for (let i = 0; i < 10; i++) box(-0.68 + 0.148 * i, 0.19, 0.649, 0.117, 0.364, 0.069, oak);
        for (let d of [-1, 1]) for (let f of [-1, 1]) box(d * 0.695, 0.647, f * 0.586, 0.091, 1.305, 0.087, dark);
        for (let d of [-1, 1]) box(0.385 * d, 1.503, 0, 0.949, 0.13, 1.7, teal, 0, -d * 0.572);
        box(0, 1.761, 0, 0.133, 0.126, 1.829, blue);
        farm(-3.89, 2, 1.67, 1.93);
    }
    if (stage === 1) {
        house(1.82, 1.73, 0.77, -0.92, tile);
        market(-1.61, 1.74, 0.7, '#bf3225');
        fence(3.65, 1.07, 1.88);
    }
    if (stage === 2) {
        house(4.39, -1.75, 0.94, -0.56, tile);
        set(-4.32, -2.47, 0, 0.24);
        rod(0, 1.196, 0, 0.66, 2.39, cream);
        for (let y of [0.2, 0.96, 1.96, 2.33]) rod(0, y, 0, y > 1 ? 0.756 : 0.675, 0.108, wood);
        for (let i = 0; i < 10; i++) box(0.65 * cos((i * tau) / 10), 1.45, 0.65 * sin((i * tau) / 10), 0.071, 0.96, 0.072, wood);
        box(0, 0.436, 0.641, 0.429, 0.89, 0.114, dark);
        cone(0, 2.821, 0, 0.894, 1.16, red);
        flag(0, 3.37, 0);
        const sails = new T.Group();
        group.add(sails);
        sails.rotation.y = 0.24;
        sails.position.copy(local(0, 2.14, 0.87));
        const rotor = new T.Group();
        sails.add(rotor);
        const b = batch(rotor, new T.BoxGeometry());
        for (let i = 0; i < 4; i++) {
            let a = (i * PI) / 2;
            b(V(-sin(a) * 0.849, cos(a) * 0.849, 0), [0.073, 1.82, 0.075], dark, [0, 0, a]);
            for (let j = 0; j < 10; j++) {
                let h = 0.45 + j * 0.135;
                b(V(-sin(a) * h + 0.193 * cos(a), cos(a) * h + 0.193 * sin(a), 0), [0.382, 0.119, 0.034], j === 8 ? red : white, [0, 0, a]);
            }
        }
        b(V(0, 0, 0.043), [0.26, 0.26, 0.187], gold);
        b.finish();
        objects.rotor = rotor;
        farm(4.72, 1.97, 2.19, 1.52);
    }
    if (stage === 3) {
        house(-1.69, 4.31, 0.85, 1.035, tile);
        house(1.57, -4.38, 1, -0.34, teal, true);
        market(4.27, 3.97, -0.93, teal);
        house(1.5, 6.42, 0.8, -1.1, red);
    }
    if (stage === 4) {
        house(-9.26, -1.35, 0.96, 0.59, red);
        house(-9.13, 1.65, 0.79, 0.99, blue);
        house(4.567, -3.89, 0.82, 0.07, red, true);
        tower(6.97, -1.36, 0.84);
        tower(7.04, 1.4, 0.76);
    }
    if (stage === 5) {
        set(0, -4.23);
        box(0, 1.347, 0, 2.196, 2.694, 1.65, '#e9cea0');
        for (let y of [0.21, 1.84, 2.57]) box(0, y, 0, 2.36, 0.135, 1.78, stone);
        for (let i = -3; i <= 3; i++) box(i * 0.319, 2.796, 0.775, 0.19, 0.27, 0.31, cream);
        box(0, 0.736, 0.853, 1.135, 1.57, 0.145, dark);
        for (let i = -3; i <= 3; i++) box(i * 0.121, 0.7, 0.935, 0.11, 1.435, 0.078, wood);
        for (let y of [0.184, 1.142]) box(0, y, 0.992, 0.94, 0.111, 0.073, iron);
        for (let d of [-1, 1]) windowAt(0.521 * d, 2.18, 0.843, 0.227, 0.35);
        tower(-0.15, -4.79, 1.145);
        tower(-1.07, -3.63, 0.754);
        tower(1.07, -3.63, 0.754);
        wall(-2.44, -4.31, 2.1);
        wall(2.35, -5.07, 3.07);
        house(4.82, 5.66, 0.88, -0.6, red);
        house(-4.08, 5.24, 0.73, 0.54, red);
    }
    if (stage === 6) {
        tower(-8.41, -3.65, 0.97);
        tower(-8.83, 3.37, 0.91);
        house(-10.77, 0.96, 0.92, -0.39, tile);
        farm(-9.17, -5.37, 2.4, 1.78);
        house(6.33, 4.18, 0.85, -1, teal);
    }
    if (stage === 7) {
        wall(-3.99, 6.38, 5.7);
        wall(3.95, 6.43, 5.55);
        tower(-1.28, 6.33, 0.82);
        tower(1.35, 6.39, 0.82);
        house(6.4, -4.63, 0.93, -0.84, red, true);
    }
    if (stage === 8) {
        tower(6.75, 6.51);
        tower(-6.88, 6.29);
        wall(6.91, 4.08, 4.8, PI / 2);
        wall(-6.88, 4.02, 4.62, PI / 2);
        wall(6.92, -3.89, 4.7, PI / 2);
        tower(6.85, -6.01, 0.91);
        wall(4.91, -5.88, 4.2);
    }

    // Successive suburbs extend along the four roads outside the castle walls.
    if (stage >= STAGES.length && stage < STAGES.length + SUBURBS) {
        const index = stage - STAGES.length;
        const [x, z] = [
            [8.72, 1.48],
            [8.86, -1.53],
            [-2.91, -7.23],
            [2.68, -7.38],
            [-3.24, 8.16],
            [3.48, 8.21],
            [-9.67, 5.14],
            [-9.33, -5.64],
            [8.81, -4.07],
            [8.72, 4.05],
            [0.95, -8.91],
            [-0.92, 9.31]
        ][index];
        house(x, z, 0.88, Math.atan2(-x, -z), [tile, teal, red][index % 3], index % 3 === 2);
        set(x, z, 0, Math.atan2(-x, -z));
        box(0, 0.006, 1.29, 0.74, 0.031, 1.28, '#e6b768');
        for (let j = 0; j < 8; j++) bush(1, 0.13, j * 0.16, 0.167, 0.21, 0.18, j % 2 ? '#599248' : '#92b739');
    }
    if (stage >= STAGES.length + SUBURBS) {
        const index = stage - STAGES.length - SUBURBS;
        const [x, z] = wardCenter(index);
        const angle = Math.atan2(-x, -z);
        for (let i = -1; i <= 1; i++) {
            let u = x + i * 1.82 * cos(angle),
                v = z - i * 1.82 * sin(angle);
            if (abs(u - stream(v)) < 1.9) u = stream(v) + (u > stream(v) ? 2 : -2);
            house(u, v, 0.78, angle, i ? tile : blue, !i);
        }
        set(x, z, 0, angle);
        box(0, 0.008, 1.2, 5.2, 0.025, 0.72, '#e6b768');
        box(0, 0.008, 2.1, 0.74, 0.025, 2.25, '#e6b768');
    }
    finish();
    return group;
}

const routes = [
    [
        [-5, 0],
        [-1.2, -0.24],
        [0, -1],
        [1.24, -0.19],
        [1.47, -0.57],
        [0.32, -1.04],
        [0.08, -2.56],
        [-0.31, -0.98],
        [-1.11, -0.03],
        [-2.86, 0.28]
    ],
    [
        [0, 3.15],
        [0.29, 1.13],
        [1.06, 0.22],
        [1.59, -0.51],
        [1.22, 0.13],
        [0, 0.98],
        [-0.71, 0.88],
        [-1.42, 0.43],
        [-0.84, 0.67],
        [0.23, 1.19]
    ],
    [
        [4.69, 0.22],
        [2.97, 0.05],
        [1.26, -0.08],
        [0.29, -1.15],
        [1.6, -0.62],
        [3.52, -0.39]
    ],
    [
        [-2.58, -2.44],
        [-2.55, -0.06],
        [-4.27, -0.14],
        [-3.93, 0.57],
        [-2.54, 0.15],
        [-2.62, -1.73]
    ],
    [
        [0.21, 3.08],
        [2.94, 3.08],
        [2.91, -2.45],
        [3.23, -0.05],
        [1.01, 0.13],
        [0.07, 1.13]
    ],
    [
        [-8.88, 0.05],
        [-5.12, -0.16],
        [-2.57, 0.14],
        [-1.15, 0.27],
        [-1.03, -0.23],
        [-5.21, -0.09]
    ],
    [
        [-0.19, 5.87],
        [0.25, 2.98],
        [-2.66, 2.91],
        [-2.57, 0.21],
        [-2.4, 3.19],
        [-0.14, 3.07]
    ],
    [
        [7.79, -0.18],
        [5.67, 0.09],
        [2.88, -0.14],
        [3.03, 2.93],
        [3.29, 0.12],
        [6.18, 0.25]
    ]
].map((route) => {
    let length = 0;
    const parts = route.map(([x, z], i) => {
        const [u, w] = route[(i + 1) % route.length],
            len = hypot(u - x, w - z);
        const seg = { x, z, dx: u - x, dz: w - z, start: length, len };
        length += len;
        return seg;
    });
    return (fraction) => {
        const d = length * fraction;
        const seg = parts.find((v) => v.start + v.len >= d) || parts.at(-1);
        const f = (d - seg.start) / seg.len;
        return [seg.x + seg.dx * f, seg.z + seg.dz * f, Math.atan2(seg.dx, seg.dz)];
    };
});
function villagers(scene, r) {
    const maxPeople = 80;
    const model = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), maxPeople * 21);
    model.frustumCulled = false;
    model.castShadow = model.receiveShadow = true;
    scene.add(model);
    const base = new T.Object3D(),
        part = new T.Object3D();
    let piece = 0;
    const colors = new Map();
    function limb(x, y, z, w, h, d, col, angle = 0, roll = 0) {
        part.position.set(x, y, z);
        part.scale.set(w, h, d);
        part.rotation.set(angle, 0, roll);
        part.updateMatrix();
        part.matrix.premultiply(base.matrix);
        model.setMatrixAt(piece, part.matrix);
        if (!colors.has(col)) colors.set(col, new T.Color(col));
        model.setColorAt(piece++, colors.get(col));
    }
    const list = Array.from({ length: maxPeople }, (_, i) => ({
        i,
        t: r(),
        d: r() * 0.3 - 0.15,
        walking: 0.95 + r() * 0.39,
        route:
            [0, 1, 0, 1, 0, 1, 2, 1, 3, 2, 1, 3, 2, 4, 0, 1, 4, 2, 6, 4, 0, 1, 6, 5, 7, 2, 3, 4, 1, 0, 1, 6, 5, 0, 1][i] ??
            floor(r() * routes.length),
        color: ['#ca361f', '#35779b', '#429573', '#e08820', '#274a89', '#af2453'][i % 6],
        hair: [dark, '#482519', '#c1722e', '#ecaa42'][i % 4],
        skin: ['#ffa774', '#ffca90', '#c18457', '#f0ba86'][i % 4],
        fall: 0,
        angle: 0,
        point: V()
    }));
    function pose(p, v, t, dt, animate) {
        const dead = p.i < v.bodies;
        const f = animate ? min(1, dt * 3.65) : 1;
        p.fall = dead ? min(1, p.fall + f * 0.72) : 0;
        const eating = !dead && v.food > 0 && (t + p.i * 1.31) % 14 < 1.8;
        const speed = dead || eating ? 0 : v.missed && !v.food ? 0.26 : 1;
        p.t = (p.t + dt * speed * p.walking * 0.053) % 1;
        const [x, z, yaw] = routes[p.route](p.t);
        const y = x < -5 && x > -7.7 ? 0.19 + 0.19 * cos((x + 6.3) * 1.16) : 0.022;
        let a = yaw - p.angle;
        p.angle += Math.atan2(sin(a), cos(a)) * (animate ? min(1, dt * 11 + 0.02) : 1);
        const step = sin(t * 10 * p.walking + p.i) * speed * 0.48;
        const lean = p.fall * PI * 0.5;
        base.position.set(x + p.d, y + abs(step) * 0.046 + p.fall * 0.139, z + p.d * 0.92);
        base.rotation.set(lean + (v.missed && !v.food && !dead ? 0.27 : 0), p.angle, 0, 'YXZ');
        base.scale.setScalar(0.9 + (p.i % 4) * 0.041);
        base.updateMatrix();
        p.point.copy(base.position).y += dead ? 0.029 : 0.46;
        const { skin, hair } = p;
        const cloth = dead ? '#746350' : p.color;
        for (let d of [-1, 1]) {
            limb(0.065 * d, 0.114, 0.086 * sin(d * step), 0.098, 0.192, 0.113, iron, d * step);
            limb(0.065 * d, 0.055, 0.033 + 0.165 * sin(d * step), 0.107, 0.094, 0.152, dark, d * step);
        }
        limb(0, 0.299, 0, 0.248, 0.253, 0.171, cloth);
        limb(0, 0.234, 0, 0.26, 0.044, 0.185, dark);
        limb(0, 0.434, 0.01, 0.208, 0.076, 0.188, white);
        limb(0, 0.565, 0.021, 0.286, 0.264, 0.253, skin);
        limb(0, 0.692, 0.006, 0.308, 0.106, 0.278, hair);
        limb(0, 0.592, -0.086, 0.311, 0.156, 0.105, hair);
        for (let d of [-1, 1]) {
            limb(d * 0.071, 0.577, 0.152, 0.029, dead ? 0.012 : 0.044, 0.021, iron);
            const carry = !eating && p.i % 3 === 0 && v.food && !dead;
            let z = carry || eating ? 0.074 : -step * 0.089 * d;
            limb(0.161 * d, 0.34, z, 0.086, 0.159, 0.105, cloth, eating ? -2.24 : carry ? -0.97 : step * d);
            limb((eating ? 0.095 : 0.16) * d, eating ? 0.459 : carry ? 0.286 : 0.257, z * 2, 0.079, 0.082, 0.086, skin);
        }
        if (eating) limb(0, 0.462 + 0.019 * sin(10 * t), 0.197, 0.153, 0.087, 0.104, gold);
        else if (p.i % 3 === 0 && v.food && !dead) limb(0, 0.354, 0.21, 0.248, 0.217, 0.164, gold);
        if (p.i % 4 === 1) {
            limb(0, 0.737, 0, 0.442, 0.044, 0.413, '#e7ac49');
            limb(0, 0.791, 0, 0.266, 0.078, 0.267, '#ffca4c');
        }
        if (p.i % 4 === 2) limb(0, 0.724, 0, 0.326, 0.129, 0.315, cloth);
    }
    return {
        list,
        update(v, t, dt, motion) {
            piece = 0;
            const count = v.bodies + min(64, v.population);
            for (let i = 0; i < count; i++) pose(list[i], v, t, motion ? dt : 0, motion);
            model.count = piece;
            model.instanceMatrix.needsUpdate = model.instanceColor.needsUpdate = true;
        }
    };
}
function extras(scene, r) {
    const b = kit(scene, r);
    for (let j = 0; j < 7; j++) {
        const x = 3.7 + r() * 1.67,
            z = -5.56 - r() * 1.48;
        b.set(x, z, h(x, z), r() * tau, 0.84);
        b.bush(0, 0.281, 0, 0.32, 0.24, 0.211, white);
        b.bush(0.26, 0.34, 0, 0.134, 0.14, 0.134, dark);
        for (let d of [-1, 1]) for (let f of [-1, 1]) b.box(d * 0.17, 0.113, f * 0.104, 0.055, 0.2, 0.061, dark);
    }
    for (let [x, z, angle] of [
        [-3.14, 0.61, 0.18],
        [-1.55, -0.77, 0.32],
        [2.26, -0.78, -0.45],
        [2.33, 2.44, -0.22],
        [-3.47, -1, 0.34]
    ]) {
        b.set(x, z, 0, angle);
        b.rod(0, 0.194, 0, 0.191, 0.388, oak);
        for (let y of [0.075, 0.285]) b.rod(0, y, 0, 0.202, 0.044, iron);
        b.box(0.33, 0.13, 0, 0.267, 0.269, 0.266, wood);
    }
    b.finish();
    const pile = new T.InstancedMesh(new T.DodecahedronGeometry(1), new T.MeshLambertMaterial(), 90);
    const dummy = new T.Object3D();
    for (let i = 0; i < 90; i++) {
        dummy.position.set(1.66 + 0.191 * ((i % 6) - 2.5), 0.459 + floor(i / 30) * 0.186, -1.59 + 0.179 * ((floor(i / 6) % 5) - 2));
        dummy.rotation.y = r() * tau;
        dummy.scale.set(0.134, 0.157, 0.138);
        dummy.updateMatrix();
        pile.setMatrixAt(i, dummy.matrix);
        pile.setColorAt(i, new T.Color(i % 2 ? '#ed922e' : '#ffd259'));
    }
    pile.frustumCulled = false;
    scene.add(pile);
    return pile;
}
export function createScene(renderer, s) {
    const scene = new T.Scene(),
        camera = new T.OrthographicCamera(-10, 10, 6, -6, 0.1, 160);
    const r = random(7391);
    const objects = { chimneys: [] };
    scene.background = new T.Color('#ffd594');
    scene.fog = new T.FogExp2('#ffe6a8', 0.015);
    const sun = new T.DirectionalLight(0xffdfac, 2.26);
    const hemi = new T.HemisphereLight(0xfff5ea, 0xe4bea1, 1.56);
    scene.add(sun, hemi);
    sun.position.set(-8, 14, 6);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 13, bottom: -12, near: 0.5, far: 46 });
    const mapSize = matchMedia('(pointer:coarse)').matches ? 1024 : 2048;
    sun.shadow.mapSize.set(mapSize, mapSize);
    sun.shadow.normalBias = 0.017;
    sun.shadow.bias = -0.00023;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    landscape(scene, r, s.total);
    const sections = Array.from({ length: STAGES.length + districtCount(s.total) }, (_, i) => build(scene, r, i, objects));
    const pile = extras(scene, r);
    const people = villagers(scene, r);
    const tmp = new T.Object3D(),
        light = glow();
    const steam = new T.InstancedMesh(
        new T.IcosahedronGeometry(1),
        new T.MeshBasicMaterial({ color: 0xfffcde, transparent: true, opacity: 0.31, depthWrite: false }),
        objects.chimneys.length * 6
    );
    steam.frustumCulled = false;
    scene.add(steam);
    const coins = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshBasicMaterial({ color: 0xffdb43 }), 48);
    coins.frustumCulled = false;
    scene.add(coins);
    const lamps = [];
    for (const [x, z, stage] of [
        [0, 0, 0],
        [1.53, -1.1, 0],
        [-1, -1, 0],
        [-1.43, 1.54, 1],
        [2, 1.36, 1],
        [-3.86, -2.14, 2],
        [4.23, -1.05, 2],
        [0.39, -2.81, 5],
        [4.22, 3.32, 3],
        [3.93, 5.98, 5],
        [-9, -0.54, 4],
        [-8.7, 0.92, 4]
    ]) {
        const glow = new T.Sprite(new T.SpriteMaterial({ map: light, color: 0xff872b, blending: T.AdditiveBlending, depthWrite: false }));
        glow.position.set(x, 0.76, z);
        glow.scale.setScalar(2.44);
        scene.add(glow);
        lamps.push([glow, stage]);
    }
    let width = 1,
        height = 1,
        aspect = 1,
        yaw = 0.395,
        angle = 0.395,
        tilt = 0.736,
        aim = 0.736,
        zoom = 1,
        close = false,
        night = false,
        last = -1,
        time = 0,
        focus = V(),
        follow = false;
    function reset() {
        angle = close ? -0.29 : 0.395;
        aim = close ? 0.317 : 0.736;
        zoom = 1;
        follow = false;
    }
    const select = (x, y) => {
        let best = 35,
            pick = null;
        for (const p of people.list.slice(0, s.v.bodies + min(64, s.v.population))) {
            let projected = p.point.clone().project(camera);
            const d = hypot((x - (projected.x + 1) / 2) * width, (y - (1 - projected.y) / 2) * height);
            if (d < best) {
                best = d;
                pick = p;
            }
        }
        if (pick) {
            s.person(pick.i);
            follow = pick;
        } else {
            follow = false;
            s.person?.(null);
        }
    };
    return {
        scene,
        camera,
        resize(w, h) {
            width = w;
            height = h;
            aspect = w / h;
        },
        update(st) {
            if (close !== st.close) {
                close = st.close;
                reset();
            }

            follow = st.track != null ? people.list[st.track] || false : false;
            const stage = level(st.v.count) + districtCount(st.v.count);
            if (stage !== last) {
                sections.forEach((g, j) => {
                    g.visible = j <= stage;
                });
                renderer.shadowMap.needsUpdate = true;
                last = stage;
            }
            night = st.night;
            sun.color.set(night ? 0x9cafe8 : 0xffdfac);
            sun.intensity = night ? 1.35 : 2.3;
            hemi.color.set(night ? 0x94b6ff : 0xfff7ed);
            hemi.groundColor.set(night ? 0xc57979 : 0xefc8ae);
            hemi.intensity = night ? 1.24 : 1.55;
            scene.fog.color.set(night ? 0x28234c : 0xffe7b0);
            scene.background.copy(scene.fog.color);
            pile.count = Math.min(90, Math.ceil(st.v.food / 4));
            for (const [l, lev] of lamps) l.visible = night && stage >= lev;
        },
        reset,
        drag(dx, dy) {
            angle += dx * 4.5;
            aim = T.MathUtils.clamp(aim + dy * 1.39, 0.17, 1.32);
            follow = false;
            if (s.track != null) s.person(null);
        },
        tap: select,
        frame(t, dt, burst, st) {
            const v = st.v;
            const f = st.motion ? 1 - Math.exp(-dt * 7) : 1;
            yaw += (angle - yaw) * f;
            tilt += (aim - tilt) * f;
            zoom += (st.zoom - zoom) * f;
            people.update(v, t, dt, st.motion);
            objects.rotor.rotation.z = t * 0.66 + 0.33;
            if (!st.motion || t - time > 0.14) {
                time = t;
                renderer.shadowMap.needsUpdate = true;
            }
            let k = 0;
            for (const [stage, p] of objects.chimneys) {
                if (stage > last || !v.food) continue;
                for (let j = 0; j < 6; j++) {
                    let x = (t * 0.31 + j / 6 + stage * 0.243) % 1;
                    tmp.position.copy(p).add(V(x * 0.47 + 0.037 * sin(x * 12), 1.12 * x, 0.075 * cos(t + x * 3)));
                    tmp.scale.setScalar(0.045 + 0.127 * x);
                    tmp.updateMatrix();
                    steam.setMatrixAt(k++, tmp.matrix);
                }
            }
            steam.count = k;
            steam.instanceMatrix.needsUpdate = true;
            coins.visible = !!burst && st.feed;
            if (coins.visible)
                for (let i = 0; i < 48; i++) {
                    const a = (tau * i) / 48,
                        d = burst ** 2 * (0.89 + (i % 5));
                    tmp.position.set(1.62 + cos(a) * d, 0.58 + sin(burst * PI) * (1 + (i % 6) * 0.48), -1.6 + sin(a) * d);
                    tmp.scale.setScalar(burst * 0.089);
                    tmp.updateMatrix();
                    coins.setMatrixAt(i, tmp.matrix);
                }
            coins.instanceMatrix.needsUpdate = true;
            const center = follow ? follow.point : close ? V(0, 0.65, 0.34) : V(-0.35, 0.33, 0);
            focus.lerp(center, f);
            const field =
                ((close ? max(5.52, 9.55 / aspect) : max(12.96, 20.85 / max(1.23, aspect))) *
                    (last >= 6 && !close ? 1.11 + 0.016 * max(0, last - 8) : 1)) /
                zoom;
            const top = follow ? 0.5 : close ? 0.53 : aspect < 1.28 ? 0.6 : 0.626;
            camera.top = field * top;
            camera.bottom = field * (top - 1);
            camera.left = -field * aspect * 0.5;
            camera.right = field * aspect * 0.5;
            const range = 24;
            camera.position.copy(focus).add(V(range * sin(yaw) * cos(tilt), range * sin(tilt), range * cos(yaw) * cos(tilt)));
            camera.lookAt(focus);
            camera.updateProjectionMatrix();
            scene.fog.density = close ? 0.016 : 0.008;
            return abs(yaw - angle) + abs(aim - tilt) + abs(zoom - st.zoom) > 0.001;
        }
    };
}
