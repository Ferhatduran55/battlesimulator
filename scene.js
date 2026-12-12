// Perspective "lines of battle" renderer: a pinhole camera over a ground plane,
// depth-sorted billboard sprites, marching lines, volleys, melee and routs.
// Purely visual — the simulation lives in war.js.

const SPACING_Z = 3.4;   // files side by side
const RANK_STEP = 2.6;   // ranks front to back
const EYE = { x: 9, y: 15, z: -96 };
const TARGET = { x: 0, y: 11, z: 4 };

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const norm = v => {
    const len = Math.hypot(v.x, v.y, v.z) || 1;
    return { x: v.x / len, y: v.y / len, z: v.z / len };
};
const cross = (a, b) => ({
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
});

function rng(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

const FORMATION_MIX = {
    balanced: { infantry: .5, ranged: .3, cavalry: .2 },
    wall: { infantry: .75, ranged: .25, cavalry: 0 },
    skirmish: { infantry: .4, ranged: .45, cavalry: .15 },
    wedge: { infantry: .45, ranged: .2, cavalry: .35 },
};

export class Battlefield {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.dirty = true;
        this.width = 0;
        this.height = 0;
        this.dpr = 1;
        this.time = 0;
        this.prev = 0;
        this.gap = 60;
        this.shake = 0;
        this.marching = false;
        this.motionless = false;
        this.loadSeq = 0;
        this.instances = { red: [], blue: [] };
        this.decor = [];
        this.fortifications = [];
        this.fortOffset = 16;
        this.flags = { red: null, blue: null };
        this.fx = { projectiles: [], sparks: [], smoke: [], numbers: [], flashes: [], dust: [] };
        this.images = new Map();
        this.backdrop = null;

        new ResizeObserver(() => this.resize()).observe(canvas);
        this.resize();
    }

    resize() {
        const rect = this.canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const width = Math.max(1, Math.round(rect.width * dpr));
        const height = Math.max(1, Math.round(rect.height * dpr));
        if (width === this.width && height === this.height && dpr === this.dpr) return;
        this.width = width;
        this.height = height;
        this.dpr = dpr;
        this.canvas.width = width;
        this.canvas.height = height;
        this.dirty = true;
    }

    // ---- battle setup -----------------------------------------------------

    configure(war) {
        this.gap = war.distance;
        this.instances = { red: [], blue: [] };
        this.fx = { projectiles: [], sparks: [], smoke: [], numbers: [], flashes: [], dust: [] };
        this.shake = 0;
        const random = rng((war.round + 1) * 101 + 7);
        for (const side of ['red', 'blue']) this.buildLine(side, war, random);
        this.buildFlags(war);
        this.buildFortifications(war);
        this.buildDecor(random);
        this.dirty = true;
    }

    buildLine(side, war, random) {
        const army = war[side];
        const n = army.count;
        const files = Math.max(8, Math.min(24, Math.round(Math.sqrt(n * 2.2))));
        const ranks = Math.ceil(n / files);
        const toward = side === 'red' ? 1 : -1;   // marching direction
        const behind = -toward;                   // where the rear ranks extend
        const mix = FORMATION_MIX[army.formation] ?? FORMATION_MIX.balanced;
        const want = {
            cavalry: Math.round(n * mix.cavalry),
            ranged: Math.round(n * mix.ranged),
        };
        want.infantry = Math.max(0, n - want.cavalry - want.ranged);

        const slots = [];
        const taken = new Set();
        const key = (r, f) => r * files + f;
        const centreFirst = [...Array(files).keys()].sort((a, b) =>
            Math.abs(a - (files - 1) / 2) - Math.abs(b - (files - 1) / 2));
        const edgeFirst = [...centreFirst].reverse();

        // Cavalry hold the flanks, ranged form the rear, infantry fill the centre.
        let cavalry = want.cavalry;
        for (let r = 0; r < ranks && cavalry > 0; r++) {
            for (const f of edgeFirst) {
                if (cavalry <= 0) break;
                const k = key(r, f);
                if (taken.has(k)) continue;
                taken.add(k);
                slots.push({ r, f, kind: 'cavalry' });
                cavalry--;
            }
        }
        let ranged = want.ranged;
        for (let r = ranks - 1; r >= 0 && ranged > 0; r--) {
            for (const f of centreFirst) {
                if (ranged <= 0) break;
                const k = key(r, f);
                if (taken.has(k)) continue;
                taken.add(k);
                slots.push({ r, f, kind: 'ranged' });
                ranged--;
            }
        }
        for (let r = 0; r < ranks; r++) {
            for (const f of centreFirst) {
                const k = key(r, f);
                if (taken.has(k)) continue;
                taken.add(k);
                slots.push({ r, f, kind: 'infantry' });
            }
        }

        for (const slot of slots) {
            this.instances[side].push({
                side,
                kind: slot.kind,
                rank: slot.r,
                z: (slot.f - (files - 1) / 2) * SPACING_Z,
                toward,
                behind,
                variant: Math.floor(random() * 3),
                scale: .92 + random() * .16,
                phase: random() * Math.PI * 2,
                state: 'idle',
                timer: 0,
                alive: true,
                frontness: ranks - slot.r,
            });
        }
        this.instances[side].sort((a, b) => a.frontness - b.frontness);
    }

    buildFlags(war) {
        this.flags = {};
        for (const side of ['red', 'blue']) {
            const army = war[side];
            const files = Math.max(8, Math.min(24, Math.round(Math.sqrt(army.count * 2.2))));
            const ranks = Math.ceil(army.count / files);
            this.flags[side] = {
                side,
                behind: side === 'red' ? -1 : 1,
                depth: ranks * RANK_STEP + 3,
                phase: side === 'red' ? 0 : 1.7,
            };
        }
    }

    buildFortifications(war) {
        this.fortifications = [];
        const files = Math.max(8, Math.min(24, Math.round(Math.sqrt(war.blue.count * 2.2))));
        const ranks = Math.ceil(war.blue.count / files);
        this.fortOffset = ranks * RANK_STEP + 7;
        if (war.type === 'siege') {
            for (let i = 0; i < 9; i++) this.fortifications.push({ kind: 'wall', t: i / 8 });
        } else if (war.type === 'raid') {
            for (const z of [-12, 0, 12]) this.fortifications.push({ kind: 'tent', z });
        }
    }

    buildDecor(random) {
        this.decor = [];
        for (let i = 0; i < 30; i++) {
            this.decor.push({
                kind: random() < .65 ? 'tuft' : 'rock',
                x: -85 + random() * 170,
                z: -46 + random() * 115,
                size: .7 + random() * .9,
                tone: random(),
            });
        }
    }

    // ---- turn events ------------------------------------------------------

    notify(turn, war) {
        const random = rng(turn.round * 7919 + 13);
        for (const side of ['red', 'blue']) {
            if (turn.ranged[side]) this.spawnVolley(side, war, turn, random);
        }
        if (turn.contact) {
            this.lunge('red', Math.min(16, 6 + (turn.casualties.blue || 0)));
            this.lunge('blue', Math.min(16, 6 + (turn.casualties.red || 0)));
            this.sparksAt(turn.casualties.red + turn.casualties.blue, random);
        }
        for (const side of ['red', 'blue']) {
            if (turn.casualties[side]) {
                this.fallSome(side, turn.casualties[side], random);
                this.spawnNumbers(side, turn.casualties[side], random);
            }
            if (turn.deserters[side]) this.fleeSome(side, turn.deserters[side], random);
            if (turn.notes.some(note => note.code === 'rout' && note.side === side)) this.fleeAll(side);
        }
        const hits = (turn.casualties.red || 0) + (turn.casualties.blue || 0);
        if (hits >= 8) this.shake = Math.min(.45, .18 + hits * .012);
        this.dirty = true;
    }

    spawnVolley(side, war, turn, random) {
        const era = war[side].era;
        const shooters = this.instances[side].filter(inst => inst.alive && inst.kind === 'ranged').slice(0, 12);
        const targets = this.instances[side === 'red' ? 'blue' : 'red'].filter(inst => inst.alive);
        const modern = era === 'gunpowder' || era === 'industrial';
        const count = Math.min(modern ? 6 : 8, Math.max(3, Math.ceil(turn.ranged[side] / 6)));
        for (let i = 0; i < count; i++) {
            const from = shooters.length ? shooters[Math.floor(random() * shooters.length)] : null;
            const to = targets.length ? targets[Math.floor(random() * targets.length)] : null;
            if (!from || !to) break;
            const fromPos = this.slotPosition(from);
            const toPos = this.slotPosition(to);
            if (modern) {
                this.fx.flashes.push({ x: fromPos.x, y: 5.2, z: fromPos.z, t: 0, dur: .12 });
                this.fx.projectiles.push({
                    kind: 'tracer', side, t: 0, dur: .34 + random() * .15,
                    from: { x: fromPos.x, y: 5.2, z: fromPos.z },
                    to: { x: toPos.x, y: 3.2, z: toPos.z },
                });
                if (random() < .55) {
                    this.fx.smoke.push({
                        x: fromPos.x + (side === 'red' ? 2.5 : -2.5), y: 5.4, z: fromPos.z,
                        t: 0, dur: 1.1, drift: side === 'red' ? 1 : -1,
                    });
                }
            } else {
                this.fx.projectiles.push({
                    kind: 'arrow', side, t: 0, dur: .55 + random() * .25,
                    from: { x: fromPos.x, y: 5.2, z: fromPos.z },
                    to: { x: toPos.x, y: 3, z: toPos.z },
                    arc: 6 + random() * 5,
                });
            }
        }
    }

    lunge(side, count) {
        let done = 0;
        for (const inst of this.instances[side]) {
            if (done >= count) break;
            if (!inst.alive || inst.state === 'fall' || inst.state === 'flee' || inst.rank > 1) continue;
            inst.state = 'strike';
            inst.timer = .34 + (done % 5) * .05;
            done++;
        }
    }

    fallSome(side, count, random) {
        const candidates = this.instances[side].filter(inst => inst.alive && inst.state !== 'fall' && inst.state !== 'flee');
        candidates.sort((a, b) => (b.rank - a.rank) || (random() - .5));
        for (let i = 0; i < Math.min(count, candidates.length); i++) {
            const inst = candidates[i];
            inst.state = 'fall';
            inst.timer = -i * .05;
        }
    }

    fleeSome(side, count, random) {
        const candidates = this.instances[side].filter(inst => inst.alive && inst.state !== 'fall' && inst.state !== 'flee');
        for (let i = 0; i < Math.min(count, candidates.length); i++) {
            const inst = candidates[Math.floor(random() * candidates.length)];
            if (inst.state !== 'flee') {
                inst.state = 'flee';
                inst.timer = 0;
            }
        }
    }

    fleeAll(side) {
        for (const inst of this.instances[side]) {
            if (!inst.alive || inst.state === 'fall') continue;
            inst.state = 'flee';
            inst.timer = 0;
        }
    }

    spawnNumbers(side, total, random) {
        const line = this.instances[side].filter(inst => inst.alive);
        if (!line.length) return;
        const anchor = line[Math.floor(random() * line.length)];
        const pos = this.slotPosition(anchor);
        this.fx.numbers.push({ x: pos.x, y: 7, z: pos.z, text: `−${total}`, side, t: 0, dur: 1.2 });
    }

    sparksAt(total, random) {
        const n = Math.min(14, 4 + Math.floor(total / 2));
        for (let i = 0; i < n; i++) {
            this.fx.sparks.push({
                x: (random() - .5) * 5, y: 3 + random() * 3, z: (random() - .5) * 44,
                vx: (random() - .5) * 8, vy: 4 + random() * 6, vz: (random() - .5) * 8,
                t: 0, dur: .5 + random() * .3,
            });
        }
    }

    // ---- projection -------------------------------------------------------

    camera() {
        const sway = this.motionless ? 0 : Math.sin(this.time * .4) * 1.6;
        const eye = { x: EYE.x + sway, y: EYE.y, z: EYE.z };
        const target = { x: TARGET.x - sway * .3, y: TARGET.y, z: TARGET.z };
        const fwd = norm(sub(target, eye));
        const right = norm(cross({ x: 0, y: 1, z: 0 }, fwd));
        const up = cross(fwd, right);
        const focal = Math.min(this.width * .82, this.height * 3.1);
        return { eye, fwd, right, up, focal, cx: this.width / 2, cy: this.height * .40 };
    }

    project(cam, x, y, z) {
        const v = { x: x - cam.eye.x, y: y - cam.eye.y, z: z - cam.eye.z };
        const depth = dot(v, cam.fwd);
        if (depth < 1) return null;
        return {
            x: cam.cx + dot(v, cam.right) * cam.focal / depth,
            y: cam.cy - dot(v, cam.up) * cam.focal / depth,
            depth,
            scale: cam.focal / depth,
        };
    }

    // ---- frame ------------------------------------------------------------

    draw(war, clock, prefs) {
        const now = clock.time;
        const dt = Math.min(.05, Math.max(0, now - (this.prev || now)));
        this.prev = now;
        this.time = now;
        this.motionless = !prefs.motion;
        this.marching = war.phase === 'running';
        const ctx = this.ctx;
        if (!this.width || !this.height) return;

        const target = war.distance;
        this.gap += (target - this.gap) * Math.min(1, dt * 7);
        if (Math.abs(target - this.gap) < .05) this.gap = target;
        this.advanceInstances(dt);
        this.advanceFx(dt);
        this.shake = Math.max(0, this.shake - dt * 1.4);

        const cam = this.camera();
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        if (this.shake > 0 && prefs.motion) {
            ctx.translate((Math.random() - .5) * this.shake * 26, (Math.random() - .5) * this.shake * 18);
        }

        const horizon = this.horizonY(cam);
        this.drawBackdrop(horizon);
        this.drawGround(cam, horizon);

        const drawables = [];
        for (const side of ['red', 'blue']) {
            for (const inst of this.instances[side]) {
                if (!inst.alive) continue;
                const pos = this.slotPosition(inst);
                const p = this.project(cam, pos.x, 0, pos.z);
                if (p) drawables.push({ depth: p.depth, type: 'unit', inst, p });
            }
        }
        for (const piece of this.fortifications) {
            const pos = this.fortPosition(piece);
            const p = this.project(cam, pos.x, 0, pos.z);
            if (p) drawables.push({ depth: p.depth, type: piece.kind, p });
        }
        for (const item of this.decor) {
            const p = this.project(cam, item.x, 0, item.z);
            if (p) drawables.push({ depth: p.depth, type: 'decor', item, p });
        }
        for (const side of ['red', 'blue']) {
            const flag = this.flags[side];
            if (!flag) continue;
            const pos = this.flagPosition(flag);
            const p = this.project(cam, pos.x, 0, pos.z);
            if (p) drawables.push({ depth: p.depth, type: 'flag', flag, p });
        }
        drawables.sort((a, b) => b.depth - a.depth);

        for (const item of drawables) {
            if (item.type === 'unit') this.drawUnit(ctx, item);
            else if (item.type === 'flag') this.drawFlag(ctx, item);
            else if (item.type === 'wall') this.drawWall(ctx, item);
            else if (item.type === 'tent') this.drawTent(ctx, item);
            else this.drawDecor(ctx, item);
        }

        this.drawProjectiles(ctx, cam);
        this.drawFx(ctx, cam, prefs);
        this.drawFog(horizon);
        ctx.restore();
        this.dirty = false;
    }

    horizonY(cam) {
        const flat = norm({ x: cam.fwd.x, y: 0, z: cam.fwd.z });
        const far = { x: cam.eye.x + flat.x * 4000, y: cam.eye.y, z: cam.eye.z + flat.z * 4000 };
        const p = this.project(cam, far.x, far.y, far.z);
        return p ? p.y : this.height * .4;
    }

    slotPosition(inst) {
        const frontX = inst.behind * this.gap / 2;
        return { x: frontX + inst.behind * inst.rank * RANK_STEP, z: inst.z };
    }

    flagPosition(flag) {
        const frontX = (flag.behind === -1 ? -1 : 1) * this.gap / 2;
        return { x: frontX + flag.behind * flag.depth, z: 0 };
    }

    fortPosition(piece) {
        const x = this.gap / 2 + this.fortOffset;
        if (piece.kind === 'wall') return { x, z: -40 + piece.t * 80 };
        return { x, z: piece.z };
    }

    advanceInstances(dt) {
        for (const side of ['red', 'blue']) {
            for (const inst of this.instances[side]) {
                if (!inst.alive) continue;
                if (inst.state === 'strike') {
                    inst.timer -= dt;
                    if (inst.timer <= 0) inst.state = 'idle';
                } else if (inst.state === 'fall') {
                    inst.timer += dt;
                    if (inst.timer > .85) inst.alive = false;
                } else if (inst.state === 'flee') {
                    inst.timer += dt;
                    if (inst.timer > 2.4) inst.alive = false;
                }
            }
        }
        if (this.marching && !this.motionless && Math.random() < dt * 26) {
            const side = Math.random() < .5 ? 'red' : 'blue';
            const line = this.instances[side];
            let picked = null;
            for (let tries = 0; tries < 6 && !picked; tries++) {
                const inst = line[Math.floor(Math.random() * line.length)];
                if (inst?.alive && inst.state === 'idle') picked = inst;
            }
            if (picked) {
                const pos = this.slotPosition(picked);
                this.fx.dust.push({ x: pos.x, y: .3, z: pos.z, t: 0, dur: .7 });
            }
        }
    }

    advanceFx(dt) {
        const keep = list => list.filter(item => (item.t += dt) < item.dur);
        this.fx.projectiles = keep(this.fx.projectiles);
        this.fx.sparks = keep(this.fx.sparks);
        this.fx.smoke = keep(this.fx.smoke);
        this.fx.numbers = keep(this.fx.numbers);
        this.fx.flashes = keep(this.fx.flashes);
        this.fx.dust = keep(this.fx.dust);
        for (const spark of this.fx.sparks) {
            spark.x += spark.vx * dt;
            spark.y += spark.vy * dt;
            spark.z += spark.vz * dt;
            spark.vy -= 18 * dt;
            if (spark.y < .2) spark.y = .2;
        }
    }

    // ---- drawing pieces ---------------------------------------------------

    drawBackdrop(horizon) {
        const ctx = this.ctx;
        const w = this.width;
        const h = Math.max(0, horizon + this.height * .06);
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#0b1020');
        sky.addColorStop(1, '#1b2440');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
        const img = this.backdrop;
        if (img && img.complete && img.naturalWidth) {
            const bottom = horizon + this.height * .06;
            const scale = w / img.naturalWidth;
            // Keep the source crop short enough that sky stays visible above the horizon.
            const sh = Math.min(img.naturalHeight, 55 + bottom / scale);
            const dh = sh * scale;
            const sway = this.motionless ? 0 : Math.sin(this.time * .18) * w * .012;
            ctx.drawImage(img, 0, 0, img.naturalWidth, sh, (w - w) / 2 + sway, bottom - dh, w, dh);
        }
    }

    drawGround(cam, horizon) {
        const ctx = this.ctx;
        const grass = ctx.createLinearGradient(0, horizon, 0, this.height);
        grass.addColorStop(0, '#4c6b3f');
        grass.addColorStop(.25, '#41603a');
        grass.addColorStop(1, '#2c452b');
        ctx.fillStyle = grass;
        ctx.fillRect(0, horizon, this.width, this.height - horizon);

        // Trampled strip where the lines collide.
        const a = this.project(cam, -7, .02, -60);
        const b = this.project(cam, 7, .02, -60);
        const c = this.project(cam, 7, .02, 95);
        const d = this.project(cam, -7, .02, 95);
        if (a && b && c && d) {
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.lineTo(c.x, c.y);
            ctx.lineTo(d.x, d.y);
            ctx.closePath();
            ctx.fillStyle = 'rgba(122, 104, 66, .32)';
            ctx.fill();
        }

        // Perspective grid for depth.
        ctx.strokeStyle = 'rgba(230, 245, 255, .05)';
        ctx.lineWidth = Math.max(1, this.dpr);
        ctx.beginPath();
        for (let x = -80; x <= 80; x += 10) {
            const p1 = this.project(cam, x, .01, -70);
            const p2 = this.project(cam, x, .01, 130);
            if (p1 && p2) {
                ctx.moveTo(p1.x, p1.y);
                ctx.lineTo(p2.x, p2.y);
            }
        }
        for (let z = -60; z <= 130; z += 10) {
            const p1 = this.project(cam, -90, .01, z);
            const p2 = this.project(cam, 90, .01, z);
            if (p1 && p2) {
                ctx.moveTo(p1.x, p1.y);
                ctx.lineTo(p2.x, p2.y);
            }
        }
        ctx.stroke();
    }

    drawUnit(ctx, item) {
        const { inst, p } = item;
        const img = this.spriteFor(inst);
        if (!img) return;
        const baseH = inst.kind === 'cavalry' ? 6.6 : 5.6;
        const h = baseH * inst.scale * p.scale;
        const w = h * (img.width / img.height);
        const bobRate = this.marching && !this.motionless ? 6.5 : 2;
        const bobAmp = this.marching && !this.motionless ? .045 : .012;
        const bob = Math.sin(this.time * bobRate + inst.phase) * h * bobAmp;
        let alpha = 1;
        let rotate = 0;
        let leanX = 0;
        let y = p.y - h * .95 - bob;

        if (inst.state === 'strike') {
            const k = 1 - Math.max(0, inst.timer) / .5;
            leanX = inst.toward * Math.sin(Math.min(1, k) * Math.PI) * w * .22;
        } else if (inst.state === 'fall') {
            const k = Math.min(1, Math.max(0, inst.timer) / .85);
            rotate = -inst.toward * k * 1.5;
            y = p.y - h * .95 + k * h * .55;
            alpha = 1 - Math.max(0, (k - .55) / .45);
        } else if (inst.state === 'flee') {
            const k = Math.min(1, inst.timer / 2.4);
            leanX = -inst.toward * k * w * .55;
            y = p.y - h * .95 - Math.abs(Math.sin(this.time * 14 + inst.phase)) * h * .06;
            alpha = 1 - Math.max(0, (k - .6) / .4);
        }

        ctx.globalAlpha = alpha * .3;
        ctx.fillStyle = '#07101c';
        ctx.beginPath();
        ctx.ellipse(p.x + leanX * .3, p.y - h * .03, w * .34, h * .1, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = alpha;
        ctx.save();
        ctx.translate(p.x + leanX, y + h);
        if (rotate) ctx.rotate(rotate);
        ctx.translate(0, -h);
        const flip = inst.side === 'blue' ? -1 : 1;
        if (flip < 0) {
            ctx.scale(-w / img.width, h / img.height);
            ctx.drawImage(img, -img.width, 0);
        } else {
            ctx.scale(w / img.width, h / img.height);
            ctx.drawImage(img, 0, 0);
        }
        ctx.restore();
        ctx.globalAlpha = 1;
    }

    spriteFor(inst) {
        const suffix = inst.state === 'strike' ? 'strike' : 'idle';
        return this.images.get(`${inst.side}-${inst.kind}-${suffix}-${inst.variant}`)
            ?? this.images.get(`${inst.side}-${inst.kind}-idle-${inst.variant}`);
    }

    drawFlag(ctx, item) {
        const { flag, p } = item;
        const h = 16 * p.scale;
        const poleW = Math.max(1, p.scale * .35);
        ctx.fillStyle = '#3a2c1c';
        ctx.fillRect(p.x - poleW / 2, p.y - h, poleW, h);
        const img = this.images.get(`flag-${flag.side}`);
        if (img && img.complete && img.naturalWidth) {
            const fw = 7.5 * p.scale;
            const fh = fw * (img.naturalHeight / img.naturalWidth);
            const wave = this.motionless ? 0 : Math.sin(this.time * 3 + flag.phase) * fh * .12;
            ctx.save();
            ctx.translate(p.x, p.y - h + fh * .1);
            ctx.transform(1, wave / fh, 0, 1, 0, 0);
            if (flag.side === 'blue') {
                ctx.scale(-1, 1);
                ctx.drawImage(img, 0, 0, fw, fh);
            } else {
                ctx.drawImage(img, 0, 0, fw, fh);
            }
            ctx.restore();
        }
    }

    drawWall(ctx, item) {
        const { p } = item;
        const segW = 10.4 * p.scale;
        const segH = 9 * p.scale;
        const x = p.x - segW / 2;
        const y = p.y - segH;
        ctx.fillStyle = '#6d7488';
        ctx.fillRect(x, y, segW, segH);
        ctx.fillStyle = '#818aa1';
        ctx.fillRect(x, y, segW, segH * .16);
        ctx.fillStyle = '#565d70';
        const merlons = 4;
        for (let i = 0; i < merlons; i++) {
            const mw = segW / (merlons * 2 - 1);
            ctx.fillRect(x + i * mw * 2, y - segH * .16, mw, segH * .16);
        }
        ctx.strokeStyle = 'rgba(30, 34, 48, .55)';
        ctx.lineWidth = Math.max(1, p.scale * .12);
        ctx.strokeRect(x, y, segW, segH);
        ctx.beginPath();
        for (let row = 1; row < 4; row++) {
            const ly = y + segH * row / 4;
            ctx.moveTo(x, ly);
            ctx.lineTo(x + segW, ly);
        }
        ctx.stroke();
    }

    drawTent(ctx, item) {
        const { p } = item;
        const w = 9 * p.scale;
        const h = 6.5 * p.scale;
        const x = p.x - w / 2;
        const y = p.y - h;
        ctx.fillStyle = '#7a5c40';
        ctx.beginPath();
        ctx.moveTo(p.x, y);
        ctx.lineTo(x + w, p.y);
        ctx.lineTo(x, p.y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#5d4530';
        ctx.beginPath();
        ctx.moveTo(p.x, y + h * .35);
        ctx.lineTo(x + w * .68, p.y);
        ctx.lineTo(x + w * .32, p.y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#2b1f16';
        ctx.fillRect(x + w * .4, y + h * .5, w * .2, h * .5);
    }

    drawDecor(ctx, item) {
        const { p, item: d } = item;
        if (d.kind === 'tuft') {
            const h = 1.6 * d.size * p.scale;
            ctx.fillStyle = d.tone > .5 ? '#577a44' : '#4a6b3c';
            for (let i = -1; i <= 1; i++) {
                const th = h - Math.abs(i) * h * .2;
                ctx.fillRect(p.x + i * h * .3 - h * .08, p.y - th, h * .16, th);
            }
        } else {
            const s = 2.2 * d.size * p.scale;
            ctx.fillStyle = d.tone > .5 ? '#5d6474' : '#494f5e';
            ctx.beginPath();
            ctx.moveTo(p.x - s, p.y);
            ctx.lineTo(p.x - s * .3, p.y - s * .8);
            ctx.lineTo(p.x + s * .6, p.y - s * .6);
            ctx.lineTo(p.x + s, p.y);
            ctx.closePath();
            ctx.fill();
        }
    }

    drawProjectiles(ctx, cam) {
        for (const shot of this.fx.projectiles) {
            const k = shot.t / shot.dur;
            const x = shot.from.x + (shot.to.x - shot.from.x) * k;
            const z = shot.from.z + (shot.to.z - shot.from.z) * k;
            const lift = shot.kind === 'arrow' ? Math.sin(k * Math.PI) * (shot.arc || 6) : 0;
            const y = shot.from.y + (shot.to.y - shot.from.y) * k + lift;
            const p = this.project(cam, x, y, z);
            if (!p) continue;
            const back = shot.kind === 'arrow' ? .05 : .16;
            const tail = this.project(
                cam,
                x - (shot.to.x - shot.from.x) * back,
                y - lift * .2,
                z - (shot.to.z - shot.from.z) * back,
            );
            if (!tail) continue;
            ctx.strokeStyle = shot.kind === 'arrow'
                ? '#f2e6c8'
                : shot.side === 'red' ? 'rgba(255,196,120,.9)' : 'rgba(160,214,255,.9)';
            ctx.lineWidth = Math.max(1, p.scale * (shot.kind === 'arrow' ? .22 : .18));
            ctx.beginPath();
            ctx.moveTo(tail.x, tail.y);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
        }
    }

    drawFx(ctx, cam, prefs) {
        for (const flash of this.fx.flashes) {
            const p = this.project(cam, flash.x, flash.y, flash.z);
            if (!p) continue;
            const k = flash.t / flash.dur;
            ctx.globalAlpha = 1 - k;
            ctx.fillStyle = '#ffe9a8';
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.scale * (1.2 + k * 1.4), 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
        }
        for (const puff of this.fx.smoke) {
            const p = this.project(cam, puff.x + puff.drift * puff.t * 3, puff.y + puff.t * 2.4, puff.z);
            if (!p) continue;
            const k = puff.t / puff.dur;
            ctx.globalAlpha = (1 - k) * .5;
            ctx.fillStyle = '#cfd4dd';
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.scale * (.7 + k * 2.4), 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
        }
        for (const spark of this.fx.sparks) {
            const p = this.project(cam, spark.x, spark.y, spark.z);
            if (!p) continue;
            ctx.globalAlpha = 1 - spark.t / spark.dur;
            ctx.fillStyle = '#ffd98a';
            ctx.fillRect(p.x, p.y, Math.max(1, p.scale * .3), Math.max(1, p.scale * .3));
            ctx.globalAlpha = 1;
        }
        for (const dust of this.fx.dust) {
            const p = this.project(cam, dust.x, dust.y, dust.z);
            if (!p) continue;
            const k = dust.t / dust.dur;
            ctx.globalAlpha = (1 - k) * .3;
            ctx.fillStyle = '#c9b98d';
            ctx.beginPath();
            ctx.ellipse(p.x, p.y, p.scale * (.4 + k * 1.4), p.scale * (.2 + k * .6), 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
        }
        if (prefs.numbers) {
            for (const num of this.fx.numbers) {
                const p = this.project(cam, num.x, num.y + num.t * 4, num.z);
                if (!p) continue;
                const k = num.t / num.dur;
                ctx.globalAlpha = 1 - Math.max(0, (k - .5) / .5);
                ctx.font = `${Math.round(Math.max(12, p.scale * 2.4))}px "Jersey 10", monospace`;
                ctx.textAlign = 'center';
                ctx.lineWidth = Math.max(2, p.scale * .3);
                ctx.strokeStyle = '#0b1020';
                ctx.strokeText(num.text, p.x, p.y);
                ctx.fillStyle = num.side === 'red' ? '#ff7a6e' : '#7db2ff';
                ctx.fillText(num.text, p.x, p.y);
                ctx.globalAlpha = 1;
            }
        }
    }

    drawFog(horizon) {
        const fog = this.ctx.createLinearGradient(0, horizon - this.height * .02, 0, horizon + this.height * .3);
        fog.addColorStop(0, 'rgba(180, 200, 220, .34)');
        fog.addColorStop(1, 'rgba(180, 200, 220, 0)');
        this.ctx.fillStyle = fog;
        this.ctx.fillRect(0, horizon - this.height * .02, this.width, this.height * .32);
    }

    // ---- sprite plumbing --------------------------------------------------

    async load(war, backdropSrc) {
        const seq = ++this.loadSeq;
        const jobs = [];
        for (const side of ['red', 'blue']) {
            const era = war[side].era;
            for (const kind of ['infantry', 'ranged', 'cavalry']) {
                for (const frame of ['idle', 'strike']) {
                    const src = `assets/units/${era}/${kind}-${side}-${frame}.png`;
                    jobs.push(this.loadImage(src).then(img => {
                        if (seq !== this.loadSeq) return;
                        for (let variant = 0; variant < 3; variant++) {
                            this.images.set(`${side}-${kind}-${frame}-${variant}`, this.tint(img, variant));
                        }
                    }));
                }
            }
            jobs.push(this.loadImage(`assets/flag-${side}.png`).then(img => {
                if (seq !== this.loadSeq) return;
                if (img) this.images.set(`flag-${side}`, img);
            }));
        }
        if (backdropSrc) {
            jobs.push(this.loadImage(backdropSrc).then(img => {
                if (seq !== this.loadSeq) return;
                this.backdrop = img;
            }));
        }
        await Promise.all(jobs);
        this.dirty = true;
    }

    loadImage(src) {
        const cached = this.images.get(src);
        if (cached) return Promise.resolve(cached);
        return new Promise(resolve => {
            const img = new Image();
            img.onload = () => { this.images.set(src, img); resolve(img); };
            img.onerror = () => resolve(null);
            img.src = src;
        });
    }

    tint(img, variant) {
        if (!img) return null;
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        if (variant === 1) {
            ctx.globalCompositeOperation = 'source-atop';
            ctx.fillStyle = 'rgba(10, 14, 30, .16)';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
        } else if (variant === 2) {
            ctx.globalCompositeOperation = 'source-atop';
            ctx.fillStyle = 'rgba(255, 246, 220, .14)';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        return canvas;
    }
}
