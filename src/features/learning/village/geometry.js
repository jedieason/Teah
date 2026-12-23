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
