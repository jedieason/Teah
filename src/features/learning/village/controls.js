// Input belongs to the visible map only. Touch sticks and camera use
// independent pointer captures, allowing a turn or jump while walking.
export function bindWalking(canvas, state, requestFrame, signal) {
    const map = canvas.closest('.map');
    const stick = map.querySelector('[data-stick]');
    const jump = map.querySelector('[data-jump]');
    const keys = new Set(),
        options = { signal };
    const input = (state.input = { forward: 0, side: 0, jump: false, fast: false, turn: 0 });
    let stickPointer = null,
        sx = 0,
        sy = 0;
    const bindings = new Set([
        'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
        'ShiftLeft', 'ShiftRight', 'Space'
    ]);
    const down = (a, b) => Number(keys.has(a) || keys.has(b));
    function sync() {
        input.forward = down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown') - sy;
        input.side = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft') + sx;
        input.turn = down('KeyE') - down('KeyQ');
        input.fast = !!down('ShiftLeft', 'ShiftRight');
        requestFrame();
    }
    function reset() {
        keys.clear();
        sx = sy = 0;
        stickPointer = null;
        input.jump = false;
        stick.firstElementChild.style.transform = '';
        sync();
    }
    function key(e) {
        if (!state.walking) return;
        if (e.type === 'keydown' && (document.activeElement !== canvas || e.metaKey || e.ctrlKey || e.altKey || e.isComposing)) return;
        if (e.type === 'keyup' && !keys.has(e.code)) return;
        if (!bindings.has(e.code)) return;
        if (e.type === 'keydown') {
            if (!e.repeat && e.code === 'Space') input.jump = true;
            keys.add(e.code);
        } else keys.delete(e.code);
        e.preventDefault();
        sync();
    }
    function joystick(e) {
        if (e.pointerId !== stickPointer) return;
        const r = stick.getBoundingClientRect();
        const dx = e.clientX - r.left - r.width / 2,
            dy = e.clientY - r.top - r.height / 2;
        const m = Math.max(Math.hypot(dx, dy), r.width * 0.315);
        sx = dx / m;
        sy = dy / m;
        stick.firstElementChild.style.transform = 'translate(' + sx * r.width * 0.3 + 'px,' + sy * r.height * 0.3 + 'px)';
        sync();
    }
    stick.addEventListener(
        'pointerdown',
        (e) => {
            if (!state.walking || stickPointer != null) return;
            e.preventDefault();
            stickPointer = e.pointerId;
            stick.setPointerCapture(e.pointerId);
            joystick(e);
        },
        options
    );
    stick.addEventListener('pointermove', joystick, options);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
        stick.addEventListener(
            type,
            (e) => {
                if (stickPointer !== e.pointerId) return;
                stickPointer = null;
                sx = sy = 0;
                stick.firstElementChild.style.transform = '';
                sync();
            },
            options
        );
    jump.addEventListener(
        'pointerdown',
        (e) => {
            if (!state.walking) return;
            e.preventDefault();
            input.jump = true;
            sync();
        },
        options
    );
    jump.addEventListener(
        'click',
        (e) => {
            if (state.walking && !e.detail) {
                input.jump = true;
                sync();
            }
        },
        options
    );
    window.addEventListener('keydown', key, options);
    window.addEventListener('keyup', key, options);
    window.addEventListener('blur', reset, options);
    canvas.addEventListener('blur', reset, options);
    document.addEventListener('visibilitychange', reset, options);
    return reset;
}
