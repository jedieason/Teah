import * as T from '../../../vendor/three/three.module.min.js';
import { V } from './geometry.js';
const { cos, sin, hypot, min, abs, PI } = Math;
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
        [-3.316, 2.19],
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
        [-0.836, -4.258],
        [-0.611, -2.25],
        [0.332, 0.537],
        [-0.768, -0.529],
        [-1.213, -1.676]
    ],
    [
        [3.919, 3.479],
        [4.295, 1.582],
        [4.462, 0.256],
        [3.178, -0.127],
        [2.954, -0.185],
        [4.273, 0.674]
    ],
    [
        [-7.108, -2.455],
        [-5.118, -3.23],
        [-4.594, -2.496],
        [-5.135, -1.451],
        [-6.536, -0.611]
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
export function villagers(scene, r) {
    const maxPeople = 80;
    const make = (g, capacity) => {
        const obj = new T.InstancedMesh(g, new T.MeshLambertMaterial(), capacity * maxPeople);
        obj.frustumCulled = false;
        obj.castShadow = obj.receiveShadow = true;
        scene.add(obj);
        return obj;
    };
    const sphere = make(new T.SphereGeometry(1, 10, 7), 12),
        robe = make(new T.CylinderGeometry(0.67, 1, 1, 12), 3);
    const base = new T.Object3D(),
        part = new T.Object3D(),
        colors = new Map();
    function piece(model, x, y, z, w, h, d, col, angle = 0, roll = 0) {
        part.position.set(x, y, z);
        part.scale.set(w, h, d);
        part.rotation.set(angle, 0, roll);
        part.updateMatrix();
        part.matrix.premultiply(base.matrix);
        model.setMatrixAt(model.count, part.matrix);
        if (!colors.has(col)) colors.set(col, new T.Color(col));
        model.setColorAt(model.count++, colors.get(col));
    }
    const list = Array.from({ length: maxPeople }, (_, i) => ({
        i,
        t: r(),
        d: r() * 0.36 - 0.18,
        walking: 0.77 + r() * 0.51,
        route: (i * 5 + Math.floor(i / 8) * 3) % routes.length,
        color: ['#98532f', '#ecbd78', '#905739', '#ad8064', '#66514c', '#c07b47'][i % 6],
        trim: ['#eab579', '#9c653d', '#7b4831', '#d79f64', '#c39874', '#905546'][i % 6],
        fall: 0,
        angle: 0,
        point: V()
    }));
    function pose(p, v, t, dt, animate) {
        const dead = p.i < v.bodies;
        p.fall = dead ? min(1, p.fall + (animate ? dt * 2.84 : 1)) : 0;
        const eating = !dead && v.food > 0 && (t + p.i * 1.31) % 14 < 1.8;
        const speed = dead || eating ? 0 : v.missed && !v.food ? 0.26 : 1;
        p.t = (p.t + dt * speed * p.walking * 0.057) % 1;
        const [x, z, yaw] = routes[p.route](p.t);
        const a = yaw - p.angle;
        p.angle += Math.atan2(sin(a), cos(a)) * (animate ? min(1, dt * 11 + 0.02) : 1);
        const step = sin(t * 9 * p.walking + p.i) * speed * 0.48;
        base.position.set(x + p.d, 0.011 + abs(step) * 0.042 + p.fall * 0.141, z + p.d * 0.92);
        base.rotation.set(p.fall * PI * 0.5 + (v.missed && !v.food && !dead ? 0.27 : 0), p.angle, 0, 'YXZ');
        base.scale.setScalar(0.742 + (p.i % 4) * 0.034);
        base.updateMatrix();
        p.point.copy(base.position).y += dead ? 0.029 : 0.334;
        const color = dead ? '#794730' : p.color,
            carry = !eating && p.i % 3 === 0 && v.food && !dead;
        for (const d of [-1, 1]) {
            piece(sphere, d * 0.067, 0.084, 0.157 * sin(d * step), 0.057, 0.094, 0.081, '#49322d', step * d);
            piece(
                sphere,
                d * 0.135,
                0.354,
                carry || eating ? 0.064 : -step * 0.116 * d,
                0.052,
                0.137,
                0.057,
                color,
                eating ? -1.67 : carry ? -0.91 : step * d,
                0.163 * d
            );
        }
        piece(robe, 0, 0.269, 0, 0.158, 0.326, 0.139, color);
        piece(robe, 0, 0.302, 0, 0.146, 0.057, 0.133, '#663e2e');
        piece(sphere, 0, 0.544, 0.004, 0.162, 0.181, 0.158, p.trim);
        piece(sphere, 0, 0.548, 0.092, 0.164, 0.14, 0.087, color);
        piece(sphere, 0, 0.526, 0.129, 0.134, 0.116, 0.069, '#503330');
        piece(sphere, 0, 0.431, 0.027, 0.178, 0.053, 0.159, p.trim);
        if (!dead) for (const d of [-1, 1]) piece(sphere, 0.052 * d, 0.534, 0.191, 0.014, 0.021, 0.015, '#f6bc68');
        if (eating || carry) piece(sphere, 0, eating ? 0.46 + 0.015 * sin(t * 10) : 0.314, 0.187, 0.1, 0.1, 0.084, '#f9b245');
    }
    return {
        list,
        update(v, t, dt, motion) {
            sphere.count = robe.count = 0;
            for (let i = 0; i < v.bodies + min(64, v.population); i++) pose(list[i], v, t, motion ? dt : 0, motion);
            for (const mesh of [sphere, robe]) {
                mesh.instanceMatrix.needsUpdate = true;
                if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
            }
        }
    };
}
