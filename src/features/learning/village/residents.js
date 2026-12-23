import * as T from '../../../vendor/three/three.module.min.js';
import { V } from './geometry.js';
import { pedestrian, advanceCrowd } from './crowd.js';
const { cos, sin, abs, PI } = Math;
export function villagers(scene, r, materials) {
    const maxPeople = 80;
    const make = (g, capacity) => {
        const obj = new T.InstancedMesh(g, new T.MeshLambertMaterial(), capacity * maxPeople);
        obj.frustumCulled = false;
        obj.castShadow = obj.receiveShadow = true;
        scene.add(obj);
        return obj;
    };
    const sphere = make(new T.SphereGeometry(1, 12, 8), 14),
        robe = make(new T.CylinderGeometry(0.67, 1, 1, 12), 3);
    const shadow = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-PI / 2), materials.shade, maxPeople);
    shadow.frustumCulled = false;
    scene.add(shadow);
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
        ...pedestrian(i, r),
        color: ['#98532f', '#ecbd78', '#905739', '#ad8064', '#66514c', '#c07b47'][i % 6],
        trim: ['#eab579', '#9c653d', '#7b4831', '#d79f64', '#c39874', '#905546'][i % 6],
        point: V()
    }));
    function pose(p, v, t) {
        const { dead, eating } = p;
        part.position.set(p.x, 0.007, p.z);
        part.scale.set(0.67, 1, 0.55 + p.fall * 0.6);
        part.rotation.set(0, p.angle, 0);
        part.updateMatrix();
        shadow.setMatrixAt(p.i, part.matrix);
        const step = sin(p.stride) * (p.pace ?? 0) * 0.48;
        const offset = 0.273 * sin((p.fall * PI) / 2);
        base.position.set(p.x - offset * sin(p.angle), 0.002 + abs(step) * 0.027 + p.fall * 0.128, p.z - offset * cos(p.angle));
        base.rotation.set(p.fall * PI * 0.5 + (v.missed && !v.food && !dead ? 0.27 : 0), p.angle, 0, 'YXZ');
        base.scale.setScalar(0.705 + (p.i % 4) * 0.027);
        base.updateMatrix();
        p.point.set(p.x, base.position.y + (dead ? 0.029 : 0.311), p.z);
        const color = dead ? '#794730' : p.color,
            carry = !eating && p.i % 3 === 0 && v.food && !dead;
        for (const d of [-1, 1]) {
            piece(sphere, d * 0.067, 0.084, 0.117 * sin(d * step), 0.057, 0.094, 0.081, '#49322d', step * d);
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
        piece(robe, 0, 0.263, 0, 0.166, 0.338, 0.139, color);
        piece(robe, 0, 0.302, 0, 0.146, 0.057, 0.133, '#663e2e');
        piece(sphere, 0.119, 0.269, 0.038, 0.047, 0.068, 0.061, '#825033');
        piece(sphere, 0, 0.306, 0.129, 0.033, 0.028, 0.011, '#d59757');
        piece(sphere, 0, 0.552, 0.004, 0.151, 0.165, 0.151, p.trim);
        piece(sphere, 0, 0.548, 0.092, 0.164, 0.14, 0.087, color);
        piece(sphere, 0, 0.526, 0.129, 0.134, 0.116, 0.069, '#503330');
        piece(sphere, 0, 0.431, 0.027, 0.178, 0.053, 0.159, p.trim);
        if (!dead) for (const d of [-1, 1]) piece(sphere, 0.052 * d, 0.534, 0.191, 0.014, 0.021, 0.015, '#f6bc68');
        if (eating || carry) piece(sphere, 0, eating ? 0.45 + 0.019 * sin(t * 10) : 0.314, 0.184, 0.085, 0.079, 0.079, '#f9b245');
    }
    return {
        list,
        update(v, t, dt, motion, walls) {
            sphere.count = robe.count = 0;
            const count = advanceCrowd(list, v, t, dt, motion, walls);
            shadow.count = count;
            for (let i = 0; i < count; i++) pose(list[i], v, t);
            shadow.instanceMatrix.needsUpdate = true;
            for (const mesh of [sphere, robe]) {
                mesh.instanceMatrix.needsUpdate = true;
                if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
            }
        }
    };
}
