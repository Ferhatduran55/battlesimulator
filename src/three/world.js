// Procedural battlefield: terrain, sky, lights, distant scenery, siege works.
import * as THREE from 'three';

export const THEMES = {
    valley: {
        ground: '#4f8a46', ground2: '#3c6f38', skyTop: '#5fb4e8', skyBottom: '#dff0f7',
        fog: '#cfe6ee', sun: '#fff4dd', amp: 12, decor: 'pines', castle: true, seed: 11,
    },
    plain: {
        ground: '#63974c', ground2: '#4d7f3d', skyTop: '#69b7ea', skyBottom: '#e8f4fa',
        fog: '#d8ecf4', sun: '#fff6e2', amp: 6, decor: 'flowers', seed: 23,
    },
    mountain: {
        ground: '#5d7d55', ground2: '#46603f', skyTop: '#7fb6dd', skyBottom: '#eef3f6',
        fog: '#dde9ef', sun: '#f4f6ff', amp: 30, decor: 'pines', rockColor: '#8d949e', seed: 37,
    },
    desert: {
        ground: '#c9a76a', ground2: '#b08d55', skyTop: '#63b0e6', skyBottom: '#f7ecd4',
        fog: '#f0e2c8', sun: '#fff1cf', amp: 9, decor: 'cacti', seed: 51,
    },
    hill: {
        ground: '#8a9a4a', ground2: '#6f8039', skyTop: '#6cb3e6', skyBottom: '#f2eede',
        fog: '#e7e6d4', sun: '#fff3d4', amp: 16, decor: 'rocks', seed: 67,
    },
    swamp: {
        ground: '#4a6b4e', ground2: '#37513c', skyTop: '#5d86a8', skyBottom: '#cdd8d2',
        fog: '#c3d0ca', sun: '#eef4ec', amp: 5, decor: 'dead', water: true, seed: 83,
    },
};

function makeNoise(seed) {
    const hash = (x, z) => {
        let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed, 1442695041);
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };
    const noise = (x, z) => {
        const ix = Math.floor(x);
        const iz = Math.floor(z);
        const fx = x - ix;
        const fz = z - iz;
        const sx = fx * fx * (3 - 2 * fx);
        const sz = fz * fz * (3 - 2 * fz);
        const a = hash(ix, iz);
        const b = hash(ix + 1, iz);
        const c = hash(ix, iz + 1);
        const d = hash(ix + 1, iz + 1);
        return (a + (b - a) * sx) * (1 - sz) + (c + (d - c) * sx) * sz;
    };
    return (x, z) => (noise(x, z) * .5 + noise(x * 2.1, z * 2.1) * .27 + noise(x * 4.3, z * 4.3) * .14) / .91;
}

function mulberry32(a) {
    return function () {
        a |= 0;
        a = a + 0x6D2B79F5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

const smooth = (edge0, edge1, x) => {
    const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
};

const battleNoise = {};

export function heightAt(fieldId, x, z) {
    const theme = THEMES[fieldId] ?? THEMES.valley;
    let noise = battleNoise[fieldId];
    if (!noise) {
        noise = battleNoise[fieldId] = makeNoise(theme.seed);
    }
    const ax = Math.abs(x);
    const az = Math.abs(z);
    // The fighting ground stays near flat; terrain swells into hills outward.
    const edge = smooth(0, 1, (Math.max(ax - 155, az - 100) - 10) / 130);
    const n = noise(x * .0075, z * .0075) - .5;
    let h = n * theme.amp * (.1 + .9 * edge);
    h += edge * edge * theme.amp * .75;
    if (theme.rockColor) h += edge * edge * 10;
    return h;
}

function terrainGeometry(fieldId) {
    const geo = new THREE.PlaneGeometry(760, 760, 120, 120);
    geo.rotateX(-Math.PI / 2);
    const theme = THEMES[fieldId] ?? THEMES.valley;
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const base = new THREE.Color(theme.ground);
    const alt = new THREE.Color(theme.ground2);
    const snow = new THREE.Color('#eef2f5');
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const h = heightAt(fieldId, x, z);
        pos.setY(i, h);
        const mix = makeNoise(theme.seed + 5)(x * .02, z * .02);
        tmp.copy(base).lerp(alt, mix);
        if (theme.rockColor && h > theme.amp * .9) tmp.lerp(new THREE.Color(theme.rockColor), smooth(theme.amp * .9, theme.amp * 1.6, h));
        if (theme.rockColor && h > 24) tmp.lerp(snow, smooth(24, 34, h));
        // gentle light/dark banding so the ground is not a flat sheet
        const shade = .92 + .16 * makeNoise(theme.seed + 9)(x * .05, z * .05);
        colors[i * 3] = tmp.r * shade;
        colors[i * 3 + 1] = tmp.g * shade;
        colors[i * 3 + 2] = tmp.b * shade;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
}

function skyDome(top, bottom) {
    const geo = new THREE.SphereGeometry(520, 32, 16);
    const mat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
            topColor: { value: new THREE.Color(top) },
            bottomColor: { value: new THREE.Color(bottom) },
        },
        vertexShader: `
            varying vec3 vPos;
            void main() {
                vPos = position;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`,
        fragmentShader: `
            uniform vec3 topColor;
            uniform vec3 bottomColor;
            varying vec3 vPos;
            void main() {
                float h = normalize(vPos).y;
                float t = smoothstep(-0.08, 0.5, h);
                gl_FragColor = vec4(mix(bottomColor, topColor, t), 1.0);
            }`,
    });
    return new THREE.Mesh(geo, mat);
}

function pineGeometry() {
    const trunk = new THREE.CylinderGeometry(.35, .5, 3, 6);
    trunk.translate(0, 1.5, 0);
    const crown = new THREE.ConeGeometry(2.4, 7.5, 7);
    crown.translate(0, 6, 0);
    const crown2 = new THREE.ConeGeometry(1.7, 5, 7);
    crown2.translate(0, 9, 0);
    return mergeSimple([trunk, crown, crown2], ['#6b4a2f', '#2f6b3a', '#357a42']);
}

function rockGeometry(color = '#8d949e') {
    const geo = new THREE.DodecahedronGeometry(1.6, 0);
    geo.scale(1.4, .8, 1.1);
    geo.translate(0, .7, 0);
    return mergeSimple([geo], [color]);
}

function cactusGeometry() {
    const body = new THREE.CylinderGeometry(.55, .65, 5, 7);
    body.translate(0, 2.5, 0);
    const arm1 = new THREE.CylinderGeometry(.3, .3, 2.2, 6);
    arm1.rotateZ(-Math.PI / 2.4);
    arm1.translate(.9, 3.2, 0);
    const arm2 = new THREE.CylinderGeometry(.3, .3, 1.7, 6);
    arm2.rotateZ(Math.PI / 2.3);
    arm2.translate(-.8, 4, 0);
    return mergeSimple([body, arm1, arm2], ['#3f7d43', '#3f7d43', '#3f7d43']);
}

function deadTreeGeometry() {
    const trunk = new THREE.CylinderGeometry(.3, .55, 6, 6);
    trunk.translate(0, 3, 0);
    const branch1 = new THREE.CylinderGeometry(.16, .24, 3.4, 5);
    branch1.rotateZ(.9);
    branch1.translate(.9, 5, 0);
    const branch2 = new THREE.CylinderGeometry(.14, .22, 2.8, 5);
    branch2.rotateZ(-1);
    branch2.translate(-.8, 5.6, 0);
    return mergeSimple([trunk, branch1, branch2], ['#5b5348', '#5b5348', '#5b5348']);
}

// Minimal merge that keeps per-part vertex colors (avoids addon import).
function mergeSimple(geometries, hexColors) {
    const positions = [];
    const normals = [];
    const colors = [];
    for (let g = 0; g < geometries.length; g++) {
        const geo = geometries[g].toNonIndexed();
        const pos = geo.attributes.position;
        const nrm = geo.attributes.normal;
        const color = new THREE.Color(hexColors[g]);
        for (let i = 0; i < pos.count; i++) {
            positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
            normals.push(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
            colors.push(color.r, color.g, color.b);
        }
        geo.dispose();
        geometries[g].dispose?.();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return out;
}

function scatterDecor(fieldId, group, heightFn) {
    const theme = THEMES[fieldId] ?? THEMES.valley;
    if (theme.decor === 'flowers') return;
    const rng = mulberry32(theme.seed * 97 + 3);
    let geometry;
    let count;
    if (theme.decor === 'pines') { geometry = pineGeometry(); count = 130; }
    else if (theme.decor === 'cacti') { geometry = cactusGeometry(); count = 70; }
    else if (theme.decor === 'dead') { geometry = deadTreeGeometry(); count = 70; }
    else { geometry = rockGeometry(theme.rockColor ?? '#8d949e'); count = 90; }

    const mesh = new THREE.InstancedMesh(
        geometry,
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }),
        count,
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    let placed = 0;
    let guard = 0;
    while (placed < count && guard++ < count * 30) {
        const x = (rng() - .5) * 700;
        const z = (rng() - .5) * 700;
        // keep the battlefield itself clear
        if (Math.abs(x) < 175 && Math.abs(z) < 115) continue;
        const y = heightFn(x, z);
        dummy.position.set(x, y - .1, z);
        dummy.rotation.y = rng() * Math.PI * 2;
        const s = .7 + rng() * .9;
        dummy.scale.set(s, s * (.85 + rng() * .5), s);
        dummy.updateMatrix();
        mesh.setMatrixAt(placed++, dummy.matrix);
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
}

function buildCastle(group, heightFn) {
    const stone = new THREE.MeshStandardMaterial({ color: '#b9bcc6', roughness: .95 });
    const roof = new THREE.MeshStandardMaterial({ color: '#3f5fb0', roughness: .8 });
    const castle = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(70, 16, 10), stone);
    wall.position.y = 8;
    castle.add(wall);
    for (const wx of [-32, -11, 11, 32]) {
        const tower = new THREE.Mesh(new THREE.BoxGeometry(12, 26, 12), stone);
        tower.position.set(wx, 13, 0);
        castle.add(tower);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(9, 12, 4), roof);
        cap.position.set(wx, 32, 0);
        cap.rotation.y = Math.PI / 4;
        castle.add(cap);
    }
    const keep = new THREE.Mesh(new THREE.BoxGeometry(24, 34, 18), stone);
    keep.position.set(0, 17, -14);
    castle.add(keep);
    const keepRoof = new THREE.Mesh(new THREE.ConeGeometry(17, 14, 4), roof);
    keepRoof.position.set(0, 41, -14);
    keepRoof.rotation.y = Math.PI / 4;
    castle.add(keepRoof);
    castle.traverse(node => { if (node.isMesh) { node.castShadow = true; node.receiveShadow = true; } });
    const x = 60;
    const z = -265;
    castle.position.set(x, heightFn(x, z), z);
    castle.scale.setScalar(1.6);
    group.add(castle);
}

export function buildWall(heightFn, blueMainX) {
    const group = new THREE.Group();
    const stone = new THREE.MeshStandardMaterial({ color: '#9aa1af', roughness: .95 });
    const merlon = new THREE.MeshStandardMaterial({ color: '#878e9c', roughness: .95 });
    const x = blueMainX - 13;
    for (let z = -62; z <= 62; z += 12.4) {
        if (Math.abs(z) < 7) continue; // gate
        const h = 9;
        const seg = new THREE.Mesh(new THREE.BoxGeometry(7, h, 11.6), stone);
        seg.position.set(x, heightFn(x, z) + h / 2, z);
        seg.castShadow = true;
        seg.receiveShadow = true;
        group.add(seg);
        for (const mz of [-4, 0, 4]) {
            const block = new THREE.Mesh(new THREE.BoxGeometry(7, 2, 2.6), merlon);
            block.position.set(x, heightFn(x, z) + h + 1, z + mz);
            block.castShadow = true;
            group.add(block);
        }
    }
    return group;
}

export function buildTents(heightFn, blueMainX) {
    const group = new THREE.Group();
    const rng = mulberry32(451);
    const cloth = new THREE.MeshStandardMaterial({ color: '#a4763f', roughness: 1 });
    const dark = new THREE.MeshStandardMaterial({ color: '#5d4326', roughness: 1 });
    const x0 = blueMainX + 16;
    for (let i = 0; i < 9; i++) {
        const x = x0 + rng() * 26;
        const z = (rng() - .5) * 120;
        const y = heightFn(x, z);
        const tent = new THREE.Mesh(new THREE.ConeGeometry(4.4, 5.6, 4), cloth);
        tent.position.set(x, y + 2.8, z);
        tent.rotation.y = Math.PI / 4 + rng() * .4;
        tent.castShadow = true;
        group.add(tent);
        const door = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.6, .4), dark);
        door.position.set(x - 3, y + 1.3, z);
        door.rotation.y = Math.PI / 2;
        group.add(door);
    }
    return group;
}

export function createWorld(fieldId) {
    const theme = THEMES[fieldId] ?? THEMES.valley;
    const group = new THREE.Group();
    const heightFn = (x, z) => heightAt(fieldId, x, z);

    const terrain = new THREE.Mesh(
        terrainGeometry(fieldId),
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }),
    );
    terrain.receiveShadow = true;
    group.add(terrain);

    const sky = skyDome(theme.skyTop, theme.skyBottom);
    group.add(sky);

    scatterDecor(fieldId, group, heightFn);
    if (theme.castle) buildCastle(group, heightFn);
    if (theme.water) {
        const waterMat = new THREE.MeshStandardMaterial({
            color: '#31556b', roughness: .35, metalness: .1, transparent: true, opacity: .8,
        });
        const rng = mulberry32(theme.seed + 40);
        for (let i = 0; i < 7; i++) {
            const x = (rng() - .5) * 500;
            const z = (rng() - .5) * 500;
            if (Math.abs(x) < 160 && Math.abs(z) < 110) continue;
            const pool = new THREE.Mesh(new THREE.CircleGeometry(8 + rng() * 16, 18), waterMat);
            pool.rotation.x = -Math.PI / 2;
            pool.position.set(x, heightFn(x, z) + .25, z);
            group.add(pool);
        }
    }

    const sun = new THREE.DirectionalLight(theme.sun, 2.1);
    sun.position.set(140, 210, -60);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -240;
    sun.shadow.camera.right = 240;
    sun.shadow.camera.top = 200;
    sun.shadow.camera.bottom = -200;
    sun.shadow.camera.far = 620;
    sun.shadow.bias = -.0006;
    const hemi = new THREE.HemisphereLight(theme.skyBottom, theme.ground, .95);

    return {
        group,
        sun,
        hemi,
        sky,
        heightFn,
        fogColor: new THREE.Color(theme.fog),
        dispose() {
            group.traverse(node => {
                if (node.geometry) node.geometry.dispose();
                if (node.material) {
                    const mats = Array.isArray(node.material) ? node.material : [node.material];
                    mats.forEach(mat => mat.dispose());
                }
            });
        },
    };
}
