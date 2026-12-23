import * as T from '../../../vendor/three/three.module.min.js';
import { walker, look, move, boom, eyeHeight } from './walk.js';

// The moving character is a visitor and never contributes to the food ledger.
export function explorer(scene, materials) {
    const body = new T.Group(),
        parts = new Map();
    const sphere = new T.SphereGeometry(1, 16, 12);
    const skirt = new T.CylinderGeometry(0.65, 1, 1, 16);
    function piece(shape, x, y, z, w, h, d, tint) {
        if (!parts.has(tint)) parts.set(tint, new T.MeshStandardMaterial({ color: tint, roughness: 0.81 }));
        const part = new T.Mesh(shape, parts.get(tint));
        part.position.set(x, y, z);
        part.scale.set(w, h, d);
        part.castShadow = part.receiveShadow = true;
        body.add(part);
        return part;
    }
    const coat = '#2d7779',
        edge = '#f4bb70',
        dark = '#483029',
        belt = '#9f5432',
        sand = '#e8ba85';
    piece(skirt, 0, 0.238, 0, 0.138, 0.276, 0.123, coat);
    piece(skirt, 0, 0.119, 0, 0.14, 0.028, 0.126, edge);
    piece(skirt, 0, 0.25, 0, 0.123, 0.043, 0.108, belt);
    piece(sphere, 0, 0.458, 0, 0.138, 0.154, 0.143, sand);
    piece(sphere, 0, 0.446, -0.067, 0.123, 0.115, 0.1, dark);
    piece(sphere, 0, 0.497, 0, 0.14, 0.069, 0.15, coat);
    piece(sphere, 0, 0.356, 0, 0.159, 0.057, 0.149, '#ca5433');
    piece(sphere, 0.015, 0.243, 0.117, 0.095, 0.078, 0.044, belt);
    piece(sphere, 0.015, 0.26, 0.152, 0.092, 0.038, 0.019, '#d18450');
    piece(sphere, 0.015, 0.244, 0.172, 0.015, 0.016, 0.008, edge);
    const limbs = [-1, 1].map((d) => {
        piece(sphere, d * 0.042, 0.441, -0.163, 0.012, 0.019, 0.012, edge);
        return {
            d,
            arm: piece(sphere, d * 0.134, 0.276, 0, 0.046, 0.116, 0.056, coat),
            foot: piece(sphere, d * 0.058, 0.062, 0, 0.051, 0.071, 0.083, dark)
        };
    });
    const shadow = new T.Mesh(new T.PlaneGeometry(0.68, 0.51).rotateX(-Math.PI / 2), materials.shade);
    scene.add(body, shadow);
    const p = walker();
    const shoulderAngle = 0.167;
    const shoulderPitch = () => T.MathUtils.clamp(p.pitch, -0.3 - shoulderAngle, 1.04 - shoulderAngle);
    function hide() {
        body.visible = shadow.visible = false;
    }
    hide();
    return {
        get player() {
            return p;
        },
        reset() {
            Object.assign(p, walker());
        },
        look(dx, dy) {
            // Discard excess mouse travel at the pitch limits so reversing is immediate.
            if (body.visible) p.pitch = shoulderPitch();
            look(p, dx, dy);
            if (body.visible) p.pitch = shoulderPitch();
        },
        hide,
        step: (input, dt, walls, people, count) => move(p, input, dt, walls, people, count),
        view(camera, walls, st) {
            const { sin, cos, max } = Math;
            const bob = p.grounded && st.motion ? 0.014 * p.pace * Math.abs(sin(p.stride)) : 0;
            body.position.set(p.x, p.y + bob, p.z);
            body.rotation.y = -p.facing;
            shadow.visible = true;
            shadow.position.set(p.x, 0.008, p.z);
            shadow.scale.setScalar(1 - p.y * 0.48);
            for (const { arm, foot, d } of limbs) {
                const swing = sin(p.stride) * d * p.pace;
                arm.rotation.x = p.grounded ? 0.69 * swing : -0.77;
                arm.rotation.z = p.grounded ? d * 0.13 : d * 1.08;
                foot.position.z = p.grounded ? 0.078 * swing : d * 0.063;
                foot.position.y = 0.068 + (p.grounded ? 0.044 * max(0, swing) : d * 0.024 + 0.03);
            }
            body.visible = st.third;
            let pitch = p.pitch;
            const height = eyeHeight + p.y + bob;
            camera.position.set(p.x, height, p.z);
            if (st.third) {
                // A wall behind the player lifts the camera above the hood instead of switching views.
                pitch = shoulderPitch() + shoulderAngle;
                const reach = 1.51 * cos(pitch);
                const distance = boom(p, walls, reach);
                const lift = T.MathUtils.smoothstep(reach - distance, 0, reach);
                const rise = T.MathUtils.lerp(1.51 * sin(pitch), 1.15, lift);
                camera.position.set(p.x - sin(p.yaw) * distance, height + rise, p.z + cos(p.yaw) * distance);
                pitch = Math.atan2(rise, distance);
            }
            camera.rotation.set(-pitch, -p.yaw, 0, 'YXZ');
            camera.fov = camera.aspect < 1.2 ? 76 : 59;
            camera.updateProjectionMatrix();
        }
    };
}
