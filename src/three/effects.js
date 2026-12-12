// Battle flourishes: volley tracers, floating loss numbers, impact dust.
import * as THREE from 'three';

function textSprite(text, color) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.font = '700 44px "DM Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(5,8,20,.85)';
    ctx.strokeText(text, 64, 32);
    ctx.fillStyle = color;
    ctx.fillText(text, 64, 32);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(6, 3, 1);
    return sprite;
}

function smokeSprite() {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(206,208,214,.95)');
    grad.addColorStop(.6, 'rgba(178,182,190,.55)');
    grad.addColorStop(1, 'rgba(170,175,185,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const texture = new THREE.CanvasTexture(canvas);
    const material = new THREE.SpriteMaterial({ map: texture, depthWrite: false, transparent: true });
    return new THREE.Sprite(material);
}

function puffSprite() {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(214,205,180,.9)');
    grad.addColorStop(1, 'rgba(214,205,180,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const texture = new THREE.CanvasTexture(canvas);
    const material = new THREE.SpriteMaterial({ map: texture, depthWrite: false, transparent: true });
    return new THREE.Sprite(material);
}

const TRACER_COLORS = {
    ancient: '#e8d9a0',
    medieval: '#e8d9a0',
    gunpowder: '#ffd97a',
    industrial: '#ffe9a8',
};

export function createEffects(group) {
    const tracers = [];
    const tracerGeo = new THREE.BoxGeometry(.12, .12, 2.4);
    for (let i = 0; i < 60; i++) {
        const mesh = new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({ color: '#ffe9a8' }));
        mesh.visible = false;
        group.add(mesh);
        tracers.push({ mesh, active: false, t: 0, dur: 1, from: new THREE.Vector3(), to: new THREE.Vector3(), arc: 4 });
    }

    const numbers = [];
    const dust = [];
    const smokes = [];
    let queue = [];

    function spawnVolley(side, era, from, to, count = 5) {
        const color = TRACER_COLORS[era] ?? '#ffe9a8';
        for (let i = 0; i < count; i++) {
            const slot = tracers.find(tr => !tr.active);
            if (!slot) break;
            slot.active = true;
            slot.t = -i * .07;
            slot.dur = .55 + Math.random() * .3;
            slot.from.copy(from).add(new THREE.Vector3(
                (Math.random() - .5) * 14,
                2 + Math.random() * 2,
                (Math.random() - .5) * 40,
            ));
            slot.to.copy(to).add(new THREE.Vector3(
                (Math.random() - .5) * 16,
                1,
                (Math.random() - .5) * 44,
            ));
            slot.arc = 5 + Math.random() * 7;
            slot.mesh.material.color.set(color);
            slot.mesh.visible = false;
        }
    }

    function spawnNumber(value, position, color) {
        if (value <= 0) return;
        const sprite = textSprite(`−${value}`, color);
        sprite.position.copy(position);
        sprite.position.y += 5;
        group.add(sprite);
        numbers.push({ sprite, t: 0 });
    }

    function spawnSmokeLine(side, era, from, to) {
        const firearms = era === 'gunpowder' || era === 'industrial';
        const count = firearms ? 9 : 4;
        const dirX = Math.sign(to.x - from.x) || 1;
        for (let i = 0; i < count; i++) {
            if (smokes.length > 46) break;
            const sprite = firearms ? smokeSprite() : puffSprite();
            sprite.position.set(
                from.x + (Math.random() - .5) * 9,
                from.y + 1.4 + Math.random() * 1.6,
                from.z + (Math.random() - .5) * 74,
            );
            const base = firearms ? .55 : .42;
            sprite.material.opacity = base;
            sprite.scale.setScalar(firearms ? 3 + Math.random() * 3.5 : 1.4 + Math.random() * 1.4);
            group.add(sprite);
            smokes.push({
                sprite,
                t: 0,
                dur: firearms ? 2.7 : 1.15,
                base,
                vx: dirX * (firearms ? 1.1 : .5) + (Math.random() - .5) * .7,
                vy: firearms ? .9 + Math.random() * .8 : .5 + Math.random() * .4,
                vz: (Math.random() - .5) * .5,
                grow: firearms ? 1.7 : .8,
            });
        }
    }

    function spawnDust(position, count = 3) {
        for (let i = 0; i < count; i++) {
            if (dust.length > 40) break;
            const sprite = puffSprite();
            sprite.position.copy(position);
            sprite.position.x += (Math.random() - .5) * 10;
            sprite.position.z += (Math.random() - .5) * 30;
            sprite.position.y += .8;
            sprite.scale.setScalar(1.5 + Math.random() * 2);
            group.add(sprite);
            dust.push({ sprite, t: 0, dur: .7 + Math.random() * .5 });
        }
    }

    function notify(turn, war, heightFn, prefs) {
        const redPos = new THREE.Vector3(war.red.main.x, 0, 0);
        const bluePos = new THREE.Vector3(war.blue.main.x, 0, 0);
        redPos.y = heightFn(redPos.x, 0);
        bluePos.y = heightFn(bluePos.x, 0);
        queue.push({
            turn,
            redPos,
            bluePos,
            eras: { red: war.red.era, blue: war.blue.era },
            numbers: Boolean(prefs?.numbers),
            at: performance.now(),
        });
    }

    function update(dt) {
        // tracers
        for (const slot of tracers) {
            if (!slot.active) continue;
            slot.t += dt;
            if (slot.t < 0) continue;
            const k = slot.t / slot.dur;
            if (k >= 1) {
                slot.active = false;
                slot.mesh.visible = false;
                continue;
            }
            slot.mesh.visible = true;
            const pos = new THREE.Vector3().lerpVectors(slot.from, slot.to, k);
            pos.y += Math.sin(Math.PI * k) * slot.arc;
            slot.mesh.position.copy(pos);
            const look = new THREE.Vector3().lerpVectors(slot.from, slot.to, Math.min(1, k + .05));
            look.y += Math.sin(Math.PI * Math.min(1, k + .05)) * slot.arc;
            slot.mesh.lookAt(look);
        }

        // queued turn effects (start tracers a beat after the turn lands)
        const now = performance.now();
        queue = queue.filter(item => {
            if (now - item.at < 60) return true;
            const { turn } = item;
            for (const side of ['red', 'blue']) {
                if (turn.ranged[side] > 0) {
                    const other = side === 'red' ? 'blue' : 'red';
                    const from = side === 'red' ? item.redPos : item.bluePos;
                    const to = other === 'red' ? item.redPos : item.bluePos;
                    spawnVolley(side, item.eras[side], from, to);
                    spawnSmokeLine(side, item.eras[side], from, to);
                }
                const lost = turn.casualties[side] + turn.deserters[side];
                if (lost > 0) {
                    const at = side === 'red' ? item.redPos : item.bluePos;
                    spawnDust(at, 2);
                    if (item.numbers) {
                        spawnNumber(lost, at, side === 'red' ? '#ff8d84' : '#8db6ff');
                    }
                }
            }
            return false;
        });

        for (let i = numbers.length - 1; i >= 0; i--) {
            const n = numbers[i];
            n.t += dt;
            n.sprite.position.y += dt * 3.2;
            n.sprite.material.opacity = Math.max(0, 1 - n.t / 1.5);
            if (n.t > 1.5) {
                group.remove(n.sprite);
                n.sprite.material.map.dispose();
                n.sprite.material.dispose();
                numbers.splice(i, 1);
            }
        }
        for (let i = smokes.length - 1; i >= 0; i--) {
            const puff = smokes[i];
            puff.t += dt;
            const k = puff.t / puff.dur;
            if (k >= 1) {
                group.remove(puff.sprite);
                puff.sprite.material.map.dispose();
                puff.sprite.material.dispose();
                smokes.splice(i, 1);
                continue;
            }
            puff.sprite.position.x += puff.vx * dt;
            puff.sprite.position.y += puff.vy * dt;
            puff.sprite.position.z += puff.vz * dt;
            puff.sprite.scale.addScalar(puff.grow * dt);
            puff.sprite.material.opacity = puff.base * (1 - k * k);
        }
        for (let i = dust.length - 1; i >= 0; i--) {
            const p = dust[i];
            p.t += dt;
            const k = p.t / p.dur;
            if (k >= 1) {
                group.remove(p.sprite);
                p.sprite.material.map.dispose();
                p.sprite.material.dispose();
                dust.splice(i, 1);
                continue;
            }
            p.sprite.scale.multiplyScalar(1 + dt * 2.4);
            p.sprite.material.opacity = 1 - k;
        }
    }

    function dispose() {
        tracerGeo.dispose();
        for (const slot of tracers) slot.mesh.material.dispose();
        for (const slot of tracers) group.remove(slot.mesh);
        for (const n of numbers) {
            group.remove(n.sprite);
            n.sprite.material.map?.dispose();
            n.sprite.material.dispose();
        }
        for (const p of [...dust, ...smokes]) {
            group.remove(p.sprite);
            p.sprite.material.map?.dispose();
            p.sprite.material.dispose();
        }
        numbers.length = 0;
        dust.length = 0;
        smokes.length = 0;
        queue = [];
    }

    return { spawnVolley, spawnNumber, spawnDust, notify, update, dispose };
}
