import * as T from '../../../vendor/three/three.module.min.js';
export const tau = Math.PI * 2,
    V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export function random(seed) {
    return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
}
export function texture(n, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = n;
    draw(canvas.getContext('2d'), n);
    const tex = new T.CanvasTexture(canvas);
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
}
export function glow() {
    return texture(128, (c, n) => {
        const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
        for (const [f, a] of [
            [0, 1],
            [0.08, 0.8],
            [0.25, 0.3],
            [0.52, 0.09],
            [1, 0]
        ])
            g.addColorStop(f, `rgba(255,255,255,${a})`);
        c.fillStyle = g;
        c.fillRect(0, 0, n, n);
    });
}
export function batch(parent, geometry, material = new T.MeshLambertMaterial(), shadow = true) {
    const temp = new T.Object3D(),
        items = [];
    function add(p, s, color, angle = 0, axis = null) {
        temp.position.copy(p);
        if (typeof s === 'number') temp.scale.setScalar(s);
        else temp.scale.set(...s);
        if (axis) temp.quaternion.setFromUnitVectors(V(0, 1, 0), axis);
        else if (Array.isArray(angle)) temp.rotation.set(...angle);
        else temp.rotation.set(0, angle, 0);
        temp.updateMatrix();
        items.push([temp.matrix.clone(), new T.Color(color)]);
    }
    add.finish = () => {
        if (!items.length) {
            geometry.dispose();
            material.dispose();
            return;
        }
        const m = new T.InstancedMesh(geometry, material, items.length);
        items.forEach(([mat, col], i) => {
            m.setMatrixAt(i, mat);
            m.setColorAt(i, col);
        });
        m.castShadow = shadow;
        m.receiveShadow = true;
        parent.add(m);
        items.length = 0;
        return m;
    };
    return add;
}
