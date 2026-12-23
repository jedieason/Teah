import * as T from '../../../vendor/three/three.module.min.js';
import { V, tau, random, glow } from './geometry.js';
import { level, STAGES, districtCount } from './history.js';
import { sky, landscape } from './desert.js';
import { district, granary } from './outpost.js';
import { primitives, finishes, workshop } from './sandstone.js';
import { villagers } from './residents.js';

const { sin, cos, min, max, hypot, PI } = Math;
function skiff(scene, shapes, materials) {
    const group = new T.Group();
    const { put, box, tube, shade, finish } = workshop(group, shapes, materials);
    const orange = '#d75f30',
        metal = '#634447',
        silver = '#b29378';
    put('ball', 0, 0.238, 0, 0.961, 0.158, 0.411, orange);
    put('ball', 0, 0.197, 0, 0.978, 0.084, 0.417, metal);
    put('ball', 0, 0.316, 0, 0.897, 0.12, 0.352, orange);
    put('ball', -0.217, 0.396, 0, 0.447, 0.158, 0.283, '#785e61');
    put('ball', -0.26, 0.426, 0, 0.349, 0.133, 0.262, '#92808a');
    tube(0.31, 0.562, 0, 0.024, 0.443, metal, 0, 0, 0.167);
    box(0.113, 0.378, 0, 0.218, 0.102, 0.382, metal);
    for (let side of [-1, 1]) {
        tube(0.667, 0.376, side * 0.321, 0.137, 0.651, silver, 0, 0, PI / 2);
        tube(0.94, 0.376, side * 0.321, 0.142, 0.15, metal, 0, 0, PI / 2);
        tube(1.02, 0.376, side * 0.321, 0.094, 0.031, '#342833', 0, 0, PI / 2);
        box(-0.36, 0.305, side * 0.344, 0.87, 0.047, 0.045, silver);
        tube(0.43, 0.376, side * 0.321, 0.14, 0.08, orange, 0, 0, PI / 2);
        tube(0.32, 0.376, side * 0.321, 0.142, 0.053, metal, 0, 0, PI / 2);
    }
    shade(0, 0, 2.34, 1.05);
    group.rotation.y = 0.337;
    group.position.set(2.619, 0, 4.675);
    finish();
    scene.add(group);
    return group;
}
function supplies(scene, r) {
    const bags = new T.InstancedMesh(new T.DodecahedronGeometry(0.082), new T.MeshLambertMaterial(), 90);
    const obj = new T.Object3D();
    for (let i = 0; i < 90; i++) {
        obj.position.copy(granary).add(V(0.136 * ((i % 7) - 3), -0.109 + 0.117 * Math.floor(i / 21), 0.121 * ((Math.floor(i / 7) % 3) - 1)));
        obj.rotation.y = r() * tau;
        obj.scale.setScalar(0.91 + 0.21 * r());
        obj.updateMatrix();
        bags.setMatrixAt(i, obj.matrix);
        bags.setColorAt(i, new T.Color(i % 2 ? '#ed922e' : '#ffd259'));
    }
    bags.frustumCulled = false;
    scene.add(bags);
    const burst = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshBasicMaterial({ color: 0xffda65 }), 36);
    burst.frustumCulled = false;
    scene.add(burst);
    return function update(v, amount) {
        bags.count = min(90, Math.ceil(v.food / 4));
        burst.visible = amount > 0;
        if (!burst.visible) return;
        for (let i = 0; i < burst.count; i++) {
            const a = (tau * i) / burst.count,
                d = amount * amount * (0.33 + (i % 6) * 0.456);
            obj.position.copy(granary).add(V(cos(a) * d, sin(amount * PI) * (1 + (i % 6) * 0.38), sin(a) * d));
            obj.scale.setScalar(0.062 * amount);
            obj.updateMatrix();
            burst.setMatrixAt(i, obj.matrix);
        }
        burst.instanceMatrix.needsUpdate = true;
    };
}
export function createScene(renderer, s) {
    const scene = new T.Scene(),
        camera = new T.PerspectiveCamera(26.7, 2, 0.1, 162);
    const r = random(7391);
    const horizon = sky(scene);
    scene.fog = new T.Fog(0xf4b38f, 24, 68);
    const sun = new T.DirectionalLight(0xffdbac, 2.6);
    sun.position.set(10, 9, -6);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 0.1, far: 47 });
    const size = matchMedia('(pointer:coarse)').matches ? 1024 : 2048;
    sun.shadow.mapSize.set(size, size);
    sun.shadow.normalBias = 0.022;
    sun.shadow.bias = -0.00019;
    const ambient = new T.HemisphereLight(0xffdfdb, 0xf3ac83, 1.86);
    const bounce = new T.DirectionalLight(0xffdecf, 0.56);
    bounce.position.set(-5, 2, 6);
    scene.add(sun, ambient, bounce);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    const materials = finishes(),
        shapes = primitives(),
        lights = [];
    landscape(scene, shapes, materials);
    const sections = Array.from({ length: STAGES.length + districtCount(s.total) }, (_, i) => district(scene, r, i, shapes, materials, lights));
    const vehicle = skiff(scene, shapes, materials);
    for (const g of Object.values(shapes)) g.dispose();
    const people = villagers(scene, r);
    const grain = supplies(scene, r);
    // Render window and lantern halos in one pass, in the same order as construction.
    const lantern = new T.MeshBasicMaterial({ map: glow(), transparent: true, depthWrite: false, blending: T.AdditiveBlending, color: 0xff881e });
    const halos = new T.InstancedMesh(new T.PlaneGeometry(), lantern, lights.length);
    halos.frustumCulled = false;
    scene.add(halos);
    const plane = new T.Object3D();
    let distance, pitch;
    let width = 1,
        height = 1,
        aspect = 1,
        yaw = 0,
        angle = 0,
        aim = 0.216,
        close = false,
        last = -1,
        time = 0;
    const focus = V(0, 1.74, 0);
    function reset() {
        angle = close ? 0.008 : 0;
        aim = close ? 0.178 : 0.216;
    }
    function select(x, y) {
        let best = 32,
            pick = null;
        for (const p of people.list.slice(0, s.v.bodies + min(64, s.v.population))) {
            const v = p.point.clone().project(camera);
            const d = hypot((x - (v.x + 1) / 2) * width, (y - (1 - v.y) / 2) * height);
            if (d < best && v.z >= -1 && v.z <= 1) {
                best = d;
                pick = p.i;
            }
        }
        s.person(pick);
    }
    return {
        scene,
        camera,
        resize(w, h) {
            width = w;
            height = h;
            aspect = w / h;
            camera.aspect = aspect;
        },
        update(st) {
            if (close !== st.close) {
                close = st.close;
                reset();
            }
            const stage = level(st.v.count) + districtCount(st.v.count);
            if (stage !== last) {
                sections.forEach((g, i) => (g.visible = i <= stage));
                vehicle.visible = stage >= 4;
                halos.count = lights.filter((light) => light.stage <= stage).length;
                renderer.shadowMap.needsUpdate = true;
                last = stage;
            }
            // Market stalls display the surplus after reserving the next meal.
            materials.produce.visible = st.v.food > st.v.population;
            const night = st.night;
            sun.intensity = night ? 1.02 : 2.26;
            sun.color.set(night ? 0xa1afff : 0xffead1);
            ambient.color.set(night ? 0xa2b5ee : 0xffdef0);
            ambient.groundColor.set(night ? 0xb2777d : 0xfeb48d);
            ambient.intensity = night ? 1.09 : 1.92;
            bounce.intensity = night ? 0.159 : 0.43;
            scene.fog.color.set(night ? 0x52436d : 0xe2a0a7);
            lantern.opacity = night ? 1 : 0.79;
        },
        reset,
        drag(dx, dy) {
            angle += dx * 4.5;
            aim = T.MathUtils.clamp(aim + dy * 1.34, 0.117, 1.32);
            if (s.track != null) s.person(null);
        },
        tap: select,
        frame(t, dt, flash, st) {
            const f = st.motion && distance !== undefined ? 1 - Math.exp(-dt * 7) : 1;
            yaw += (angle - yaw) * f;
            people.update(st.v, t, dt, st.motion);
            if (!st.motion || t - time > 0.149) {
                time = t;
                renderer.shadowMap.needsUpdate = true;
            }
            grain(st.v, st.feed ? flash : 0);
            const follow = st.track != null ? people.list[st.track] : null;
            const middle = follow ? follow.point : close ? V(0, 0.781, -0.24) : V(0, 1.74, 0);
            focus.lerp(middle, f);
            const expansion = close || follow ? 0 : min(0.36, max(0, last - 5) * 0.024);
            const portrait = max(0, 1 - min(1, aspect / 1.83));
            // Lift the camera clear of the roofs when circling behind the plaza.
            const rise = follow ? 0.469 : close ? 0.443 * Math.abs(sin(yaw / 2)) : 0.12 * expansion + 0.32 * portrait;
            const targetPitch = min(1.426, aim + rise);
            const targetDistance = ((close ? 9.62 : 21.75) * (1 + expansion + portrait * 0.46)) / st.zoom;
            pitch = T.MathUtils.lerp(pitch ?? targetPitch, targetPitch, f);
            distance = T.MathUtils.lerp(distance ?? targetDistance, targetDistance, f);
            camera.position.copy(focus).add(V(distance * sin(yaw) * cos(pitch), distance * sin(pitch), distance * cos(yaw) * cos(pitch)));
            camera.lookAt(focus);
            camera.updateProjectionMatrix();
            plane.quaternion.copy(camera.quaternion);
            for (let i = 0; i < halos.count; i++) {
                plane.position.copy(lights[i].at);
                plane.scale.setScalar(lights[i].size);
                plane.updateMatrix();
                halos.setMatrixAt(i, plane.matrix);
            }
            halos.instanceMatrix.needsUpdate = true;
            scene.fog.near = distance - 1.08;
            scene.fog.far = distance + 39;
            // Retain the twin suns in the wider establishing shot of the outer wards.
            horizon(aspect, yaw, pitch - 0.03 * expansion, st.night);
        }
    };
}
