// Low-poly soldiers built from boxes, rendered with InstancedMesh per army.
// Bodies and legs are instanced separately so soldiers stride, kneel to fire
// and fall as individuals instead of sliding around as one solid block.
import * as THREE from 'three';
import { FORMATIONS } from '../../eras.js';

export const SIDES = ['red', 'blue'];
export const KINDS = ['infantry', 'ranged', 'cavalry'];

const SIDE_COLORS = { red: '#d8443a', blue: '#3d6fd8' };
const ERA_STEEL = {
    ancient: '#b58b3a',
    medieval: '#aeb6c4',
    gunpowder: '#3a4150',
    industrial: '#2f3542',
};
const SKIN = '#e8c39a';
const TROUSERS = '#3a3f4a';
const ANCIENT_TROUSERS = '#8a6238';

// Spacing stays loose so formations read as separate bodies of troops.
const SPACING = {
    infantry: { file: 2.1, rank: 2.3 },
    ranged: { file: 2.3, rank: 2.4 },
    cavalry: { file: 3.1, rank: 3.4 },
};

function box(w, h, d, x, y, z, color, ry = 0) {
    const geo = new THREE.BoxGeometry(w, h, d);
    if (ry) geo.rotateY(ry);
    geo.translate(x, y, z);
    const n = geo.attributes.position.count;
    const colors = new Float32Array(n * 3);
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
}

function merge(geos) {
    const positions = [];
    const normals = [];
    const colors = [];
    for (const geo of geos) {
        const flat = geo.index ? geo.toNonIndexed() : geo;
        const pos = flat.attributes.position;
        const nrm = flat.attributes.normal;
        const col = flat.attributes.color;
        for (let i = 0; i < pos.count; i++) {
            positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
            normals.push(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
            colors.push(col.getX(i), col.getY(i), col.getZ(i));
        }
        if (flat !== geo) flat.dispose();
        geo.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return out;
}

function helmet(era, side) {
    const steel = ERA_STEEL[era];
    const cloth = SIDE_COLORS[side];
    if (era === 'ancient') {
        return [
            box(.36, .2, .36, 0, 1.76, 0, steel),
            box(.08, .16, .4, 0, 1.9, 0, cloth),
        ];
    }
    if (era === 'medieval') {
        return [
            box(.38, .3, .38, 0, 1.78, 0, steel),
            box(.4, .08, .4, 0, 1.62, 0, '#8d95a3'),
        ];
    }
    if (era === 'gunpowder') {
        return [
            box(.46, .1, .42, 0, 1.76, 0, '#252a33'),
            box(.3, .1, .3, 0, 1.84, 0, cloth),
        ];
    }
    return [
        box(.36, .18, .36, 0, 1.77, 0, cloth),
        box(.44, .06, .4, 0, 1.7, .04, '#232830'),
    ];
}

function weapon(era, kind) {
    const steel = '#c9d0da';
    const wood = era === 'ancient' ? '#8a6238' : '#6b4a2f';
    if (kind === 'ranged') {
        if (era === 'ancient' || era === 'medieval') {
            return [
                box(.07, 1.3, .07, .44, 1.15, .05, wood),
                box(.1, .1, .1, .44, 1.8, .05, steel),
            ];
        }
        return [
            box(.09, 1.5, .11, .42, 1.2, .12, '#4a3a28'),
            box(.05, .3, .05, .42, 2.0, .12, steel),
        ];
    }
    if (kind === 'cavalry') {
        if (era === 'ancient') {
            return [box(.07, 2.6, .07, .5, 1.9, .1, wood), box(.1, .16, .1, .5, 3.2, .1, steel)];
        }
        if (era === 'medieval') {
            return [box(.09, 1.9, .09, .5, 2.1, .1, steel), box(.14, .14, .5, .5, 2.9, .35, '#d8dce4')];
        }
        return [box(.1, 1.3, .12, .5, 2.0, .1, '#4a3a28'), box(.05, .26, .05, .5, 2.7, .1, steel)];
    }
    // infantry
    if (era === 'ancient') {
        return [
            box(.07, 2.4, .07, .45, 1.3, .05, wood),
            box(.1, .18, .1, .45, 2.55, .05, steel),
        ];
    }
    if (era === 'medieval') {
        return [box(.1, 1.2, .1, .45, 1.35, .08, steel), box(.24, .1, .1, .45, .78, .08, '#8d95a3')];
    }
    return [box(.1, 1.5, .12, .45, 1.25, .1, '#4a3a28'), box(.05, .3, .05, .45, 2.0, .1, steel)];
}

function shield(era, side) {
    const cloth = SIDE_COLORS[side];
    if (era === 'ancient') {
        return [box(.12, .62, .62, -.46, 1.1, 0, cloth), box(.14, .2, .2, -.5, 1.1, 0, ERA_STEEL.ancient)];
    }
    if (era === 'medieval') {
        return [box(.12, .7, .5, -.46, 1.1, 0, '#8d95a3'), box(.14, .5, .34, -.48, 1.1, 0, cloth)];
    }
    if (era === 'gunpowder') {
        return [box(.1, .5, .4, -.46, 1.15, 0, '#4a3a28')];
    }
    return [];
}

// One leg geometry, pivot at the hip (local origin), hanging down to y=-.78.
function legGeometry(era) {
    const trousers = era === 'ancient' ? ANCIENT_TROUSERS : TROUSERS;
    const leg = box(.24, .78, .28, 0, .39, 0, trousers);
    leg.translate(0, -.78, 0);
    return leg;
}

/**
 * Builds the merged body geometry (and leg geometry for foot soldiers).
 * Returns { body, legs } where legs is a single hip-pivoted geometry or null.
 */
function buildHuman(era, kind, side) {
    const cloth = SIDE_COLORS[side];
    const steel = ERA_STEEL[era];
    const geos = [];
    const mounted = kind === 'cavalry';

    if (mounted) {
        const horse = era === 'industrial' || era === 'gunpowder' ? '#4d3826' : '#6b4a2f';
        geos.push(box(.6, .7, 1.7, 0, 1.05, 0, horse));
        geos.push(box(.4, .6, .5, 0, 1.5, .85, horse));
        geos.push(box(.34, .4, .6, 0, 1.75, 1.15, horse));
        geos.push(box(.14, 1.0, .18, -.2, .5, .6, '#3d2c1d'));
        geos.push(box(.14, 1.0, .18, .2, .5, .6, '#3d2c1d'));
        geos.push(box(.14, 1.0, .18, -.2, .5, -.6, '#3d2c1d'));
        geos.push(box(.14, 1.0, .18, .2, .5, -.6, '#3d2c1d'));
        geos.push(box(.16, .5, .3, 0, 1.4, -.95, '#3d2c1d'));
        // rider
        geos.push(box(.5, .6, .4, 0, 2.1, .1, cloth));
        geos.push(box(.16, .5, .18, -.3, 2.05, .15, cloth));
        geos.push(box(.16, .5, .18, .3, 2.05, .15, cloth));
        geos.push(box(.3, .3, .3, 0, 2.6, .1, SKIN));
        for (const part of helmet(era, side)) geos.push(part.translate(0, .85, .1));
        for (const part of weapon(era, kind)) geos.push(part.translate(0, .85, .1));
        return { body: merge(geos), legs: null };
    }

    // torso, arms, head (legs are instanced separately)
    geos.push(box(.64, .66, .36, 0, 1.13, 0, era === 'gunpowder' || era === 'industrial' ? cloth : steel));
    if (era !== 'ancient') geos.push(box(.4, .5, .06, 0, 1.14, .21, cloth));
    geos.push(box(.16, .56, .2, -.4, 1.16, 0, era === 'ancient' ? SKIN : steel));
    geos.push(box(.16, .56, .2, .4, 1.16, 0, era === 'ancient' ? SKIN : steel));
    geos.push(box(.3, .3, .3, 0, 1.55, 0, SKIN));
    if (era === 'medieval') geos.push(box(.32, .2, .32, 0, 1.5, .04, '#2b2f38'));
    for (const part of helmet(era, side)) geos.push(part);
    for (const part of weapon(era, kind)) geos.push(part);
    for (const part of shield(era, side)) geos.push(part);
    if (kind === 'ranged' && (era === 'gunpowder' || era === 'industrial')) {
        geos.push(box(.4, .5, .2, 0, 1.15, -.26, '#4a3a28'));
    }
    return { body: merge(geos), legs: legGeometry(era) };
}

function hash01(n) {
    let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}

// Deterministic per-soldier jitter so the formation never looks like a grid.
function jitter(seed) {
    return [(hash01(seed) - .5) * 1.1, (hash01(seed + 7919) - .5) * .9];
}

function splitKinds(det, formationShare) {
    if (det.kind !== 'mixed') return Array(det.maxCount).fill(det.kind);
    const share = formationShare;
    const nInf = Math.round(det.maxCount * share.infantry);
    const nCav = Math.round(det.maxCount * share.cavalry);
    const kinds = [];
    for (let i = 0; i < det.maxCount; i++) kinds.push(i < nInf ? 'infantry' : i < nInf + nCav ? 'cavalry' : 'ranged');
    return kinds;
}

const clamp01 = v => Math.min(1, Math.max(0, v));

/**
 * Builds instanced soldier sets for both armies and syncs them to the war every
 * frame: slot layout from detachments, stride/kneel/flee/fall animation.
 * `moment` carries recent volley timestamps per side for firing poses.
 */
export function createArmyRenderer(war, heightFn, { maxCount }) {
    const group = new THREE.Group();
    const sets = {};
    const material = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: .86,
        metalness: .1,
    });

    const eraOf = { red: war.red.era, blue: war.blue.era };

    for (const side of SIDES) {
        const army = war[side];
        const era = army.era;
        const formationShare = FORMATIONS[army.formation].share;
        const kindTotals = { infantry: 0, ranged: 0, cavalry: 0 };
        const plans = [];
        for (const det of army.detachments) {
            const kinds = splitKinds(det, formationShare);
            plans.push({ det, kinds });
            for (const k of kinds) kindTotals[k]++;
        }
        const meshes = {};
        const counters = { infantry: 0, ranged: 0, cavalry: 0 };
        for (const kind of KINDS) {
            const cap = kindTotals[kind];
            if (!cap) continue;
            const { body, legs } = buildHuman(era, kind, side);
            const bodyMesh = new THREE.InstancedMesh(body, material, cap);
            bodyMesh.castShadow = true;
            bodyMesh.receiveShadow = true;
            bodyMesh.frustumCulled = false;
            bodyMesh.count = cap;
            const entry = { body: bodyMesh };
            if (legs) {
                const legA = new THREE.InstancedMesh(legs.clone(), material, cap);
                const legB = new THREE.InstancedMesh(legs, material, cap);
                for (const legMesh of [legA, legB]) {
                    legMesh.castShadow = true;
                    legMesh.receiveShadow = true;
                    legMesh.frustumCulled = false;
                    legMesh.count = cap;
                }
                entry.legA = legA;
                entry.legB = legB;
                group.add(legA, legB);
            }
            group.add(bodyMesh);
            meshes[kind] = entry;
        }

        // flat soldier registry in detachment order
        const soldiers = [];
        for (const { det, kinds } of plans) {
            const sp = det.kind === 'cavalry' ? SPACING.cavalry
                : det.kind === 'ranged' ? SPACING.ranged
                    : SPACING.infantry;
            const files = Math.max(6, Math.min(kinds.length, Math.round(48 / sp.file)));
            const ranks = Math.ceil(kinds.length / files);
            let indexInDet = 0;
            for (const kind of kinds) {
                const slot = counters[kind]++;
                const row = Math.floor(indexInDet / files);
                const file = indexInDet % files;
                const [jx, jz] = jitter(slot * 31 + (side === 'red' ? 5 : 991) + det.id.length * 13);
                soldiers.push({
                    kind,
                    slot,
                    // index inside THIS detachment — decides alive/fallen state
                    detIndex: indexInDet,
                    meshes: meshes[kind],
                    det,
                    row,
                    file,
                    ox: (row - (ranks - 1) / 2) * sp.rank + jx,
                    oz: (file - (files - 1) / 2) * sp.file + jz,
                    phase: hash01(slot * 17 + 3) * Math.PI * 2,
                    scale: .93 + hash01(slot * 29 + 11) * .14,
                    fallAt: -10,
                });
                indexInDet++;
            }
        }
        sets[side] = { meshes, soldiers, lastCounts: Object.fromEntries(army.detachments.map(d => [d.id, d.count])) };
    }

    const root = new THREE.Object3D();
    const legDummy = new THREE.Object3D();
    const euler = new THREE.Euler();
    const legMatrix = new THREE.Matrix4();

    function sync(warNow, time, prefs, moment) {
        const motion = prefs.motion !== false;
        for (const side of SIDES) {
            const set = sets[side];
            const army = warNow[side];
            const dir = side === 'red' ? 1 : -1;
            const volley = moment?.[side];
            const volleyAge = volley ? time - volley.volleyAt : 99;
            const volleyActive = volley && volley.shots > 0 && volleyAge >= 0 && volleyAge < 1.7 && motion;
            const era = eraOf[side];
            const firearms = era === 'gunpowder' || era === 'industrial';

            for (const det of army.detachments) {
                if (det.count < set.lastCounts[det.id]) {
                    for (const s of set.soldiers) {
                        if (s.det === det && s.detIndex >= det.count && s.fallAt < 0) {
                            s.fallAt = time;
                        }
                    }
                    set.lastCounts[det.id] = det.count;
                } else if (det.count > set.lastCounts[det.id]) {
                    set.lastCounts[det.id] = det.count;
                    for (const s of set.soldiers) {
                        if (s.det === det && s.detIndex >= det.count) s.fallAt = -10;
                    }
                }
            }

            for (const s of set.soldiers) {
                const det = s.det;
                const alive = s.detIndex < det.count;
                const fleeing = det.state === 'fleeing';
                const engaged = det.state === 'engaged' || det.engaged;
                const moving = det.state === 'advancing' || det.state === 'marching';

                const x = det.x + s.ox * (fleeing ? 1.3 : 1);
                const z = det.z + s.oz;
                const groundY = heightFn(x, z);

                let y = groundY;
                let yaw = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
                let pitch = 0;
                let roll = 0;
                let scale = s.scale;
                let kneel = 0;
                let recoil = 0;

                // firing pose: front rank drops to one knee, files ripple out
                if (alive && volleyActive) {
                    const delay = s.file * .045 + (s.row > 0 ? .14 : 0);
                    const t = volleyAge - delay;
                    if (t > 0) {
                        const pose = t < .16 ? t / .16 : t < 1.05 ? 1 : clamp01(1 - (t - 1.05) / .55);
                        kneel = s.row === 0 ? pose : pose * .2;
                        if (firearms && s.row > 0) {
                            recoil = Math.exp(-(((t - .12) * 8) ** 2));
                        }
                    }
                }

                if (!alive) {
                    // corpse: drop flat, one leg folded for a natural look
                    const t = Math.min(1, Math.max(0, (time - s.fallAt) / .45));
                    pitch = -Math.PI / 2 * t;
                    y = groundY + .12 + (1 - t) * .4;
                    yaw += (hash01(s.slot * 13) - .5) * .8 * t;
                    roll = (hash01(s.slot * 7) - .5) * .5 * t;
                    if (t <= 0) scale = 0;
                } else if (fleeing) {
                    yaw = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
                    pitch = -.16;
                    y += Math.abs(Math.sin(time * 9 + s.phase)) * .16;
                } else if (engaged) {
                    const lunge = Math.sin(time * 7 + s.phase);
                    y += Math.abs(lunge) * .05;
                    roll = lunge * .1;
                    pitch = .06 * lunge;
                } else if (moving && motion) {
                    y += Math.abs(Math.sin(time * 4.4 + s.phase)) * .07;
                    roll = Math.sin(time * 4.4 + s.phase) * .05;
                    pitch = -.05;
                } else if (motion) {
                    y += Math.sin(time * 1.6 + s.phase) * .018;
                }

                if (kneel > 0) {
                    y -= .36 * kneel;
                    pitch += .13 * kneel;
                }
                if (recoil > 0) pitch += .09 * recoil;

                root.position.set(x, y, z);
                euler.set(pitch, yaw, roll, 'YXZ');
                root.quaternion.setFromEuler(euler);
                root.scale.setScalar(scale);
                root.updateMatrix();
                s.meshes.body.setMatrixAt(s.slot, root.matrix);

                if (s.meshes.legA) {
                    // stride swing, opposite per leg; frozen while kneeling
                    let swingA = 0;
                    let swingB = 0;
                    if (alive && motion) {
                        const stride = Math.sin(time * 6.4 + s.phase + s.file * .18);
                        if (fleeing) {
                            const fast = Math.sin(time * 11 + s.phase);
                            swingA = fast * .85;
                            swingB = -fast * .85;
                        } else if (engaged) {
                            const shuffle = Math.sin(time * 5.2 + s.phase);
                            swingA = shuffle * .16;
                            swingB = -shuffle * .16;
                        } else if (moving) {
                            swingA = stride * .5;
                            swingB = -stride * .5;
                        } else {
                            const idle = Math.sin(time * 1.4 + s.phase) * .03;
                            swingA = idle;
                            swingB = -idle;
                        }
                        if (kneel > .35) {
                            const hold = 1 - Math.min(1, (kneel - .35) / .3);
                            swingA *= hold;
                            swingB *= hold;
                        }
                    } else if (!alive && (time - s.fallAt) > .5 && s.fallAt > 0) {
                        swingA = .5;
                        swingB = -.25;
                    }

                    legDummy.position.set(-.16, .8, 0);
                    legDummy.rotation.set(swingA, 0, 0);
                    legDummy.updateMatrix();
                    legMatrix.multiplyMatrices(root.matrix, legDummy.matrix);
                    s.meshes.legA.setMatrixAt(s.slot, legMatrix);

                    legDummy.position.set(.16, .8, 0);
                    legDummy.rotation.set(swingB, 0, 0);
                    legDummy.updateMatrix();
                    legMatrix.multiplyMatrices(root.matrix, legDummy.matrix);
                    s.meshes.legB.setMatrixAt(s.slot, legMatrix);
                }
            }
            for (const kind of KINDS) {
                const entry = set.meshes[kind];
                if (!entry) continue;
                entry.body.instanceMatrix.needsUpdate = true;
                if (entry.legA) {
                    entry.legA.instanceMatrix.needsUpdate = true;
                    entry.legB.instanceMatrix.needsUpdate = true;
                }
            }
        }
    }

    function dispose() {
        for (const side of SIDES) {
            for (const kind of KINDS) {
                const entry = sets[side]?.meshes[kind];
                if (!entry) continue;
                entry.body.geometry.dispose();
                group.remove(entry.body);
                if (entry.legA) {
                    entry.legA.geometry.dispose();
                    entry.legB.geometry.dispose();
                    group.remove(entry.legA, entry.legB);
                }
            }
        }
        material.dispose();
    }

    return { group, sync, dispose, eraOf };
}
