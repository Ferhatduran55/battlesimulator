// RTS-style camera: orbit with left drag, pan with right/middle drag or W/S,
// zoom with the wheel or pinch, rotate with Q/E. Smoothed toward a desired pose.
import { Vector3 } from 'three';

const UP = new Vector3(0, 1, 0);

export function createRtsCamera(camera, dom) {
    const state = {
        target: new Vector3(0, 0, 0),
        yaw: .72,
        pitch: .5,
        dist: 165,
    };
    const desired = {
        target: state.target.clone(),
        yaw: .72,
        pitch: .5,
        dist: 165,
    };

    const pointers = new Map();
    let lastX = 0;
    let lastY = 0;
    let pinchDist = 0;
    const keys = new Set();

    const clampPitch = v => Math.min(1.25, Math.max(.14, v));
    const clampDist = v => Math.min(340, Math.max(26, v));

    function pan(dx, dz) {
        const { yaw } = desired;
        const forward = new Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
        const right = new Vector3().crossVectors(forward, UP).negate();
        const scale = desired.dist * .0016;
        desired.target.addScaledVector(forward, dz * scale);
        desired.target.addScaledVector(right, dx * scale);
        desired.target.x = Math.min(240, Math.max(-240, desired.target.x));
        desired.target.z = Math.min(180, Math.max(-180, desired.target.z));
    }

    function onPointerDown(event) {
        dom.setPointerCapture?.(event.pointerId);
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        lastX = event.clientX;
        lastY = event.clientY;
        if (pointers.size === 2) {
            const [a, b] = [...pointers.values()];
            pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
        }
        if (event.pointerType === 'touch') event.preventDefault();
    }

    function onPointerMove(event) {
        if (!pointers.has(event.pointerId)) return;
        const prev = pointers.get(event.pointerId);
        const dx = event.clientX - prev.x;
        const dy = event.clientY - prev.y;
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

        if (pointers.size === 2) {
            const [a, b] = [...pointers.values()];
            const dist = Math.hypot(a.x - b.x, a.y - b.y);
            if (pinchDist > 0) desired.dist = clampDist(desired.dist * (pinchDist / Math.max(1, dist)));
            pinchDist = dist;
            pan(-dx * .5, -dy * .5);
            return;
        }

        const rotate = event.pointerType === 'touch'
            || event.button === 0
            || (event.buttons & 1);
        const panMode = event.pointerType !== 'touch' && ((event.buttons & 2) || (event.buttons & 4));
        if (panMode) {
            pan(-dx, dy);
        } else if (rotate) {
            desired.yaw -= dx * .006;
            desired.pitch = clampPitch(desired.pitch + dy * .005);
        }
        lastX = event.clientX;
        lastY = event.clientY;
    }

    function onPointerUp(event) {
        pointers.delete(event.pointerId);
        if (pointers.size < 2) pinchDist = 0;
    }

    function onWheel(event) {
        event.preventDefault();
        desired.dist = clampDist(desired.dist * Math.exp(event.deltaY * .0011));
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
        // keyboard driving
        const speed = 90 * dt * (state.dist / 165 + .55);
        if (keys.has('w')) pan(0, speed);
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
        // gently pull back so whole formations stay visible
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

    return { update, dispose, frame, state, desired };
}
