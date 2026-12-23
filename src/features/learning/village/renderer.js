import { WebGLRenderer } from '../../../vendor/three/three.module.min.js';
import { bindWalking } from './controls.js';
import { bindImmersion } from './immersion.js';
import { createScene } from './scene.js';

// Keep the GPU and the render loop scoped to a single visit to the overview.
export function renderVillage(canvas, state, context, onFailure) {
    const renderer = new WebGLRenderer({ canvas, context, antialias: true });
    let world;
    try {
        world = createScene(renderer, state);
    } catch (error) {
        renderer.dispose();
        throw error;
    }
    let id = 0,
        width = 0,
        height = 0,
        visible = false,
        disposed = false;
    let last = 0,
        time = 0,
        burst = -10,
        drag,
        dirty = true;
    function schedule() {
        if (!disposed && visible && !document.hidden && width && height && !id) id = requestAnimationFrame(frame);
    }
    function frame(now) {
        id = 0;
        if (disposed || !visible || document.hidden) return;
        if (!dirty && now - last < (state.walking ? 15 : 30)) {
            schedule();
            return;
        }
        const dt = Math.min(0.08, (now - last) / 1000);
        last = now;
        if (state.motion) time += dt;
        try {
            const flash = state.motion ? Math.max(0, 1 - (time - burst) / 1.5) : 0;
            const walkingActive = world.frame(time, dt, flash, state);
            world.render();
            canvas.dataset.ready = 'true';
            dirty = false;
            if (state.motion || walkingActive) schedule();
        } catch (error) {
            onFailure(error);
        }
    }
    let inputActive = false;
    function update() {
        if (state.walking !== inputActive) {
            inputActive = state.walking;
            if (!inputActive) immersion.exit();
            drag = null;
            resetControls();
        }
        world.update(state);
        dirty = true;
        schedule();
    }
    function resize() {
        width = canvas.clientWidth;
        height = canvas.clientHeight;
        if (!width || !height) return;
        renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75, 1920 / width));
        renderer.setSize(width, height, false);
        world.resize(width, height);
        update();
    }
    const sizes = new ResizeObserver(resize);
    const visibility = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible) resize();
        else resetControls();
    });
    sizes.observe(canvas);
    visibility.observe(canvas);
    const listeners = new AbortController();
    const { signal } = listeners;
    const resetControls = bindWalking(canvas, state, schedule, signal);
    const immersion = bindImmersion(canvas, state.leave, (dx, dy) => {
        if (!state.walking) return;
        world.drag(dx / 1400, -dy / 710);
        dirty = true;
        schedule();
    }, signal);
    document.addEventListener('visibilitychange', schedule, { signal });
    canvas.addEventListener('webglcontextlost', onFailure, { signal });
    canvas.addEventListener(
        'pointerdown',
        (e) => {
            if (e.button !== 0 || drag || (!e.isPrimary && !state.walking)) return;
            if (state.walking && e.pointerType === 'mouse') return;
            if (state.walking) canvas.focus({ preventScroll: true });
            drag = { id: e.pointerId, x: e.clientX, y: e.clientY, distance: 0 };
            canvas.setPointerCapture(e.pointerId);
        },
        { signal }
    );
    canvas.addEventListener(
        'pointermove',
        (e) => {
            if (drag?.id !== e.pointerId || !canvas.hasPointerCapture(e.pointerId)) return;
            const dx = e.clientX - drag.x,
                dy = e.clientY - drag.y;
            drag.distance += Math.hypot(dx, dy);
            drag.x = e.clientX;
            drag.y = e.clientY;
            if (drag.distance >= 5) {
                world.drag(dx / width, dy / height);
                dirty = true;
                schedule();
            }
        },
        { signal }
    );
    canvas.addEventListener(
        'pointerup',
        (e) => {
            if (drag?.id !== e.pointerId) return;
            if (e.isPrimary && drag?.distance < 5) world.tap(e.offsetX / width, e.offsetY / height);
            drag = null;
        },
        { signal }
    );
    for (const event of ['pointercancel', 'lostpointercapture'])
        canvas.addEventListener(
            event,
            (e) => {
                if (drag?.id === e.pointerId) drag = null;
            },
            { signal }
        );
    update();
    return {
        update,
        enter: immersion.enter,
        reset() {
            world.reset();
            update();
        },
        burst() {
            burst = time;
            schedule();
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            cancelAnimationFrame(id);
            listeners.abort();
            sizes.disconnect();
            visibility.disconnect();
            const resources = new Set();
            world.scene.traverse((object) => {
                if (object.isInstancedMesh) object.dispose();
                if (object.shadow) object.shadow.dispose();
                if (object.geometry) resources.add(object.geometry);
                if (object.material) resources.add(object.material);
                if (object.material?.map) resources.add(object.material.map);
            });
            world.dispose();
            resources.forEach((resource) => resource.dispose());
            renderer.dispose();
        }
    };
}
