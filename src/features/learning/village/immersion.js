// Keep the browser's input and display modes scoped to a single walk.
// CSS fills the viewport even when an embedded browser disallows fullscreen.
export function bindImmersion(canvas, leave, turn, signal) {
    const map = canvas.closest('.map');
    const hint = map.querySelector('.walk-keys');
    const options = { signal };
    let active = false;
    let fullscreen = false;
    let locked = false;
    let paused = false;
    let scrollY = 0;

    function showHint() {
        hint.textContent = paused
            ? '點場景繼續轉頭　Esc 返回俯瞰'
            : 'WASD 移動　滑鼠轉頭　空白鍵跳躍　Shift 跑步　V 切換視角　點擊釋放游標　Esc 返回俯瞰';
    }
    function capture() {
        paused = false;
        showHint();
        canvas.focus({ preventScroll: true });
        // Fullscreen consumes activation, so request pointer lock first.
        // https://developer.mozilla.org/en-US/docs/Web/API/Element/requestPointerLock
        try {
            canvas.requestPointerLock?.()?.catch(() => {});
        } catch {
            // Without capture, mouse movement over the canvas still controls the camera.
        }
    }
    function release() {
        paused = true;
        showHint();
        if (document.pointerLockElement === canvas) document.exitPointerLock();
    }
    function onLock() {
        const wasLocked = locked;
        locked = document.pointerLockElement === canvas;
        if (locked && !active) document.exitPointerLock();
        if (wasLocked && !locked && active && !paused) leave();
    }
    function onFullscreen() {
        const wasFullscreen = fullscreen;
        fullscreen = document.fullscreenElement === map;
        if (fullscreen && !active) document.exitFullscreen().catch(() => {});
        if (wasFullscreen && !fullscreen && active) leave();
    }
    document.addEventListener('fullscreenchange', onFullscreen, options);
    document.addEventListener('pointerlockchange', onLock, options);
    document.addEventListener(
        'mousemove',
        (e) => {
            if (!active || paused || e.sourceCapabilities?.firesTouchEvents) return;
            if (document.pointerLockElement !== canvas && (e.target !== canvas || document.activeElement !== canvas)) return;
            turn(e.movementX || 0, e.movementY || 0);
        },
        options
    );
    canvas.addEventListener(
        'pointerdown',
        (e) => {
            if (!active || e.pointerType !== 'mouse' || e.button !== 0) return;
            if (document.pointerLockElement === canvas || (!paused && document.activeElement === canvas)) release();
            else capture();
        },
        options
    );
    canvas.addEventListener(
        'keydown',
        (e) => {
            if (active && e.key === 'Tab') release();
        },
        options
    );
    function exit() {
        if (!active) return;
        active = false;
        locked = fullscreen = false;
        if (document.pointerLockElement === canvas) document.exitPointerLock();
        // The original page can be shorter than the fullscreen window. Restore its
        // scroll offset and focus after Chrome has returned to the original size.
        function restore() {
            if (active || signal.aborted || !map.isConnected) return;
            window.scrollTo({ top: scrollY, behavior: 'instant' });
            map.closest('.village').querySelector('[data-act=view]')?.focus({ preventScroll: true });
        }
        if (document.fullscreenElement === map) document.exitFullscreen().then(restore, restore);
        else restore();
    }
    signal.addEventListener('abort', exit, { once: true });
    return {
        enter(touch) {
            scrollY = window.scrollY;
            active = true;
            paused = false;
            if (touch) canvas.focus({ preventScroll: true });
            else capture();
            try {
                map.requestFullscreen?.({ navigationUI: 'hide' })?.catch(() => {});
            } catch {
                // The map already occupies the viewport.
            }
        },
        exit
    };
}
