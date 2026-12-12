// React host for the WebGL battlefield: world, armies, RTS camera, effects.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { buildTents, buildWall, createWorld } from './three/world.js';
import { createArmyRenderer } from './three/soldiers.js';
import { createRtsCamera } from './three/camera.js';
import { createEffects } from './three/effects.js';

const FLAG_COLORS = { red: '#d8443a', blue: '#3d6fd8' };

function buildFlags(war, heightFn) {
    const group = new THREE.Group();
    const loader = new THREE.TextureLoader();
    const parts = [];
    for (const side of ['red', 'blue']) {
        const dir = side === 'red' ? 1 : -1;
        const poleX = war[side].main.x - dir * 17;
        const y = heightFn(poleX, 0);
        const pole = new THREE.Mesh(
            new THREE.CylinderGeometry(.22, .3, 15, 6),
            new THREE.MeshStandardMaterial({ color: '#4b3823', roughness: 1 }),
        );
        pole.position.set(poleX, y + 7.5, 0);
        pole.castShadow = true;
        group.add(pole);

        const geo = new THREE.PlaneGeometry(7.5, 4.6, 12, 5);
        geo.translate(dir * 3.75, 0, 0);
        const material = new THREE.MeshStandardMaterial({
            color: FLAG_COLORS[side],
            side: THREE.DoubleSide,
            transparent: true,
            alphaTest: .35,
            roughness: .9,
        });
        const flag = new THREE.Mesh(geo, material);
        flag.position.set(poleX, y + 12.4, 0);
        flag.castShadow = true;
        group.add(flag);
        loader.load(
            `assets/flag-${side}.png`,
            texture => {
                texture.colorSpace = THREE.SRGBColorSpace;
                material.map = texture;
                material.needsUpdate = true;
            },
            undefined,
            () => { /* keep the solid color if the texture is missing */ },
        );
        parts.push({ flag, geo, dir, base: Float32Array.from(geo.attributes.position.array) });
    }

    return {
        group,
        update(time) {
            for (const part of parts) {
                const pos = part.geo.attributes.position;
                const base = part.base;
                for (let i = 0; i < pos.count; i++) {
                    const bx = base[i * 3];
                    const by = base[i * 3 + 1];
                    const edge = Math.abs(bx) / 7.5;
                    const wave = Math.sin(time * 3.4 + bx * 1.1 + by * .5) * .55 * edge;
                    pos.setZ(i, base[i * 3 + 2] + wave);
                }
                pos.needsUpdate = true;
                part.geo.computeVertexNormals();
            }
        },
        dispose() {
            for (const part of parts) {
                part.geo.dispose();
                part.flag.material.map?.dispose();
                part.flag.material.dispose();
            }
        },
    };
}

export default function Scene({ warRef, version, field, prefs }) {
    const canvasRef = useRef(null);
    const propsRef = useRef({ warRef, prefs, field });
    propsRef.current = { warRef, prefs, field };
    const apiRef = useRef(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        const container = canvas.parentElement;
        const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.06;

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(52, 1, .5, 1600);

        // Ground point under the cursor — used for zoom-toward-cursor.
        const raycaster = new THREE.Raycaster();
        const ndc = new THREE.Vector2();
        function groundPoint(cx, cy) {
            if (!world) return null;
            const rect = canvas.getBoundingClientRect();
            if (!rect.width || !rect.height) return null;
            ndc.set(
                ((cx - rect.left) / rect.width) * 2 - 1,
                -((cy - rect.top) / rect.height) * 2 + 1,
            );
            raycaster.setFromCamera(ndc, camera);
            const { origin, direction } = raycaster.ray;
            if (Math.abs(direction.y) < 1e-5) return null;
            let t = (0 - origin.y) / direction.y;
            if (t <= 0) return null;
            const p = new THREE.Vector3().copy(origin).addScaledVector(direction, t);
            t = (world.heightFn(p.x, p.z) - origin.y) / direction.y;
            if (t <= 0) return null;
            p.copy(origin).addScaledVector(direction, t);
            p.x = Math.min(250, Math.max(-250, p.x));
            p.z = Math.min(190, Math.max(-190, p.z));
            p.y = world.heightFn(p.x, p.z);
            return p;
        }

        const controls = createRtsCamera(camera, canvas, groundPoint);
        // small debug handle so automated tests can assert camera behaviour
        canvas.__rts = controls;

        let world = null;
        let armies = null;
        let effects = null;
        let effectsGroup = null;
        let flags = null;
        let lastLogLen = 0;
        let raf = 0;
        let prev = 0;
        let disposed = false;
        // recent volley timestamps per side -> firing poses in the renderer
        const moment = {
            red: { volleyAt: -99, shots: 0 },
            blue: { volleyAt: -99, shots: 0 },
        };

        function rebuild() {
            const { warRef: wr, field: fieldId } = propsRef.current;
            const war = wr.current;
            if (world) {
                scene.remove(world.group);
                scene.remove(world.sun);
                scene.remove(world.hemi);
                world.dispose();
            }
            if (armies) {
                scene.remove(armies.group);
                armies.dispose();
            }
            if (effects) {
                effects.dispose();
                scene.remove(effectsGroup);
            }
            if (flags) {
                scene.remove(flags.group);
                flags.dispose();
            }

            world = createWorld(fieldId);
            scene.add(world.group);
            scene.add(world.sun);
            scene.add(world.hemi);
            scene.fog = new THREE.Fog(world.fogColor, 260, 900);

            armies = createArmyRenderer(war, world.heightFn, {});
            scene.add(armies.group);

            effectsGroup = new THREE.Group();
            effects = createEffects(effectsGroup);
            scene.add(effectsGroup);

            if (war.type === 'siege') {
                world.group.add(buildWall(world.heightFn, war.blue.main.x));
            } else if (war.type === 'raid') {
                world.group.add(buildTents(world.heightFn, war.blue.main.x));
            }

            flags = buildFlags(war, world.heightFn);
            scene.add(flags.group);

            lastLogLen = war.log.length;
        }

        function resize() {
            const rect = container.getBoundingClientRect();
            const w = Math.max(1, Math.round(rect.width));
            const h = Math.max(1, Math.round(rect.height));
            renderer.setSize(w, h, false);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
        }

        const observer = new ResizeObserver(resize);
        observer.observe(container);

        function frame(now) {
            if (disposed) return;
            const dt = Math.min(.1, (now - prev) / 1000) || .016;
            prev = now;
            const { warRef: wr, prefs: pf } = propsRef.current;
            const war = wr.current;
            const time = now / 1000;

            if (war.log.length !== lastLogLen && war.log.length > 0) {
                const turn = war.log[war.log.length - 1];
                effects.notify(turn, war, world.heightFn, pf);
                for (const side of ['red', 'blue']) {
                    if (turn.ranged[side] > 0) {
                        moment[side] = { volleyAt: time, shots: turn.ranged[side] };
                    }
                }
                lastLogLen = war.log.length;
            }

            controls.update(dt);
            armies.sync(war, time, pf, moment);
            effects.update(dt);
            flags.update(time);
            world.sky.position.copy(camera.position);
            world.sky.update?.(time);
            renderer.render(scene, camera);
            raf = requestAnimationFrame(frame);
        }

        apiRef.current = {
            rebuild,
            resize,
        };

        rebuild();
        resize();
        raf = requestAnimationFrame(frame);

        return () => {
            disposed = true;
            cancelAnimationFrame(raf);
            observer.disconnect();
            controls.dispose();
            if (world) {
                world.dispose();
                scene.remove(world.group, world.sun, world.hemi);
            }
            if (armies) {
                armies.dispose();
                scene.remove(armies.group);
            }
            if (effects) effects.dispose();
            if (effectsGroup) scene.remove(effectsGroup);
            if (flags) {
                flags.dispose();
                scene.remove(flags.group);
            }
            renderer.dispose();
            apiRef.current = null;
        };
    }, []);

    useEffect(() => {
        apiRef.current?.rebuild();
    }, [field, version]);

    return <canvas id="armies" ref={canvasRef} aria-hidden="true" />;
}
