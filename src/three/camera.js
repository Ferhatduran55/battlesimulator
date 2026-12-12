// RTS camera with a "grab the world" feel:
//   left-drag / one finger  -> pan (the ground follows the cursor)
//   right- or middle-drag   -> orbit (scene rotates with the cursor)
//   wheel / pinch           -> zoom, in toward the point under the cursor
//   W/S pan, Q/E orbit, touch twist orbits.
import { Vector3 } from 'three';

const UP = new Vector3(0, 1, 0);
const MIN_DIST = 26;
const MAX_DIST = 340;

export function createRtsCamera(camera, dom, groundPoint) {
    const state = {
        target: new Vector3(0, 0, 0),
        yaw: -1.15,
        pitch: .42,
        dist: 135,
    };
    const desired = {
        target: state.target.clone(),
        yaw: -1.15,
        pitch: .42,
        dist: 135,
    };

    const pointers = new Map();
    let pinchDist = 0;
    let pinchAngle = 0;
    const keys = new Set();

    const clampPitch = v => Math.min(1.25, Math.max(.14, v));
    const clampDist = v => Math.min(MAX_DIST, Math.max(MIN_DIST, v));

    // basis vectors for the current view
    function basis() {
        const forward = new Vector3(-Math.sin(desired.yaw), 0, -Math.cos(desired.yaw));
        const right = new Vector3().crossVectors(forward, UP); // screen-right
        return { forward, right };
    }

    function pan(screenDx, screenDy) {
        const { forward, right } = basis();
        const scale = desired.dist * .0016;
        // The ground follows the cursor: drag right to slide the view west,
        // drag down to slide it north (like pulling a paper map down).
        desired.target.addScaledVector(right, -screenDx * scale);
        desired.target.addScaledVector(forward, screenDy * scale);
        desired.target.x = Math.min(240, Math.max(-240, desired.target.x));
        desired.target.z = Math.min(180, Math.max(-180, desired.target.z));
    }

    function orbit(dx, dy) {
        desired.yaw -= dx * .006;           // scene follows the cursor
        desired.pitch = clampPitch(desired.pitch + dy * .005);
    }

    function zoom(deltaY) {
        const factor = Math.exp(deltaY * .0011);
        const before = desired.dist;
        desired.dist = clampDist(desired.dist * factor);
        // Zooming in slides the focus toward the ground point under the cursor.
        if (factor < 1 && groundPoint && lastPointer) {
            const point = groundPoint(lastPointer.x, lastPointer.y);
            if (point) {
                const amount = (1 - desired.dist / before) * .55;
                desired.target.lerp(point, Math.min(.6, amount));
            }
        }
    }

    let lastPointer = null;

    function pointerCount() {
        return pointers.size;
    }

    function onPointerDown(event) {
        dom.setPointerCapture?.(event.pointerId);
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        lastPointer = { x: event.clientX, y: event.clientY };
        if (pointers.size === 2) {
            const [a, b] = [...pointers.values()];
            pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
            pinchAngle = Math.atan2(b.y - a.y, b.x - a.x);
        }
        if (event.pointerType === 'touch') event.preventDefault();
    }

    function onPointerMove(event) {
        const prev = pointers.get(event.pointerId);
        if (!prev) return;
        const dx = event.clientX - prev.x;
        const dy = event.clientY - prev.y;
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        lastPointer = { x: event.clientX, y: event.clientY };

        if (pointers.size === 2) {
            // pinch = zoom only; two-finger twist = orbit
            const [a, b] = [...pointers.values()];
            const dist = Math.hypot(a.x - b.x, a.y - b.y);
            const angle = Math.atan2(b.y - a.y, b.x - a.x);
            if (pinchDist > 0 && dist > 0) {
                desired.dist = clampDist(desired.dist * (pinchDist / dist));
            }
            let da = angle - pinchAngle;
            if (da > Math.PI) da -= Math.PI * 2;
            if (da < -Math.PI) da += Math.PI * 2;
            desired.yaw += da;
            pinchDist = dist;
            pinchAngle = angle;
            return;
        }

        const isTouch = event.pointerType === 'touch';
        const leftHeld = (event.buttons & 1) !== 0;
        const rotateHeld = (event.buttons & 2) !== 0 || (event.buttons & 4) !== 0;
        if (isTouch) {
            pan(dx, dy);
        } else if (rotateHeld) {
            orbit(dx, dy);
        } else if (leftHeld) {
            pan(dx, dy);
        }
    }

    function onPointerUp(event) {
        pointers.delete(event.pointerId);
        if (pointers.size < 2) {
            pinchDist = 0;
            pinchAngle = 0;
        }
        if (pointers.size === 0) lastPointer = { x: event.clientX, y: event.clientY };
    }

    function onWheel(event) {
        event.preventDefault();
        lastPointer = { x: event.clientX, y: event.clientY };
        zoom(event.deltaY);
    }

    function onKeyDown(event) {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const tag = event.target?.tagName;
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || event.target?.isContentEditable) return;
        if (document.querySelector('dialog[open]')) return;
        const key = event.key.toLowerCase();
        if (['w', 's', 'q', 'e'].includes(key)) keys.add(key);
    }

    function onKeyUp(event) {
        keys.delete(event.key.toLowerCase());
    }

    function onContextMenu(event) {
        event.preventDefault();
    }

    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('pointercancel', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });
    dom.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    function update(dt) {
        const speed = 90 * dt * (state.dist / 135 + .55);
        if (keys.has('w')) pan(0, speed);    // W slides the view forward
        if (keys.has('s')) pan(0, -speed);
        if (keys.has('q')) desired.yaw += dt * 1.4;
        if (keys.has('e')) desired.yaw -= dt * 1.4;

        const ease = 1 - Math.exp(-dt * 9);
        state.target.lerp(desired.target, ease);
        state.yaw += (desired.yaw - state.yaw) * ease;
        state.pitch += (desired.pitch - state.pitch) * ease;
        state.dist += (desired.dist - state.dist) * ease;

        const cp = Math.cos(state.pitch);
        camera.position.set(
            state.target.x + Math.sin(state.yaw) * cp * state.dist,
            state.target.y + Math.sin(state.pitch) * state.dist,
            state.target.z + Math.cos(state.yaw) * cp * state.dist,
        );
        camera.lookAt(state.target);
    }

    function frame(bound) {
        desired.dist = clampDist(Math.max(desired.dist, bound));
    }

    function dispose() {
        dom.removeEventListener('pointerdown', onPointerDown);
        dom.removeEventListener('pointermove', onPointerMove);
        dom.removeEventListener('pointerup', onPointerUp);
        dom.removeEventListener('pointercancel', onPointerUp);
        dom.removeEventListener('wheel', onWheel);
        dom.removeEventListener('contextmenu', onContextMenu);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
    }

    return { update, dispose, frame, state, desired, pointerCount };
}
