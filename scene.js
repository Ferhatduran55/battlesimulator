import { SIDES, UNITS } from './battle.js';

const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
const mix = (from, to, amount) => from + (to - from) * amount;
const weather = {
    valley: '#fff2a1', mountain: '#ffffff', desert: '#ffd76e',
    plain: '#ffc5da', hill: '#ff922b', swamp: '#a2ffbd',
};

// The canvas only paints the foreground. The environment stays on a static layer.
export class Battlefield {
    constructor(canvas) {
        this.ctx = canvas.getContext('2d');
        this.sprites = {};
        for (const side of SIDES) {
            this.load(`flag-${side}`);
            for (const unit of Object.keys(UNITS)) this.load(`units/${unit}-${side}`);
        }
        const observer = new ResizeObserver(([{ contentRect }]) => {
            const scale = Math.min(window.devicePixelRatio, 2);
            canvas.width = Math.round(contentRect.width * scale);
            canvas.height = Math.round(contentRect.height * scale);
            this.ctx.imageSmoothingEnabled = false;
            this.dirty = true;
        });
        observer.observe(canvas);
    }

    load(name) {
        const image = new Image();
        image.onload = () => {
            this.sprites[name] = image;
            this.dirty = true;
        };
        image.src = `assets/${name}.png`;
    }

    draw(battle, clock, settings) {
        const { width: w, height: h } = this.ctx.canvas;
        if (!w || !h) return;
        this.dirty = false;
        this.ctx.clearRect(0, 0, w, h);
        const time = settings.motion ? clock.time : 0;
        const age = clock.time - clock.lastHit;
        const size = Math.min(h * .245, w * .155);
        const travel = settings.motion ? Math.min(1, (battle.round + clock.progress) * 1.12) : 1;
        const approach = battle.phase === 'ready' ? 0 : (1 - Math.cos(Math.PI * travel)) / 2;
        const line = w * (.5 + (battle.redShare - 50) * .0018 * approach);
        const last = battle.log.at(-1);
        const center = w / 2;
        const flagOffset = Math.min(w * .35, w * .46 - size * 1.12);

        if (settings.motion) this.particles(w, h, time, battle.field);
        for (const side of SIDES) {
            const army = battle[side];
            if (!army.count) continue;
            const dir = side === 'red' ? 1 : -1;
            const lead = mix(center - dir * w * .12, line - dir * size * .39, approach);
            const flagX = mix(center, line, approach) - dir * flagOffset * (1 - .2 * approach);
            this.flag(side, dir, flagX, h, size, time);
            const hit = settings.motion ? Math.max(0, 1 - age * 3.6) : 0;
            const force = hit * (last?.[side].lost ? -1 : 1);
            this.formation(side, army, dir, lead, size, time, approach, force);
        }
        if (last && age < .77 && battle.phase !== 'finished') {
            this.impact(last, line, h, size, age, settings);
        }
    }

    flag(side, dir, x, h, size, time) {
        const img = this.sprites[`flag-${side}`];
        if (!img) return;
        const ctx = this.ctx;
        const px = size / 43;
        const top = Math.round(h * .84 - px * 90);
        ctx.fillStyle = '#261524';
        ctx.fillRect(x - 2 * px, top - 3 * px, 4 * px, 94 * px);
        ctx.fillStyle = '#ae642f';
        ctx.fillRect(x - px, top, 2 * px, 90 * px);
        ctx.fillStyle = '#ffcb56';
        ctx.fillRect(x, top, px, 89 * px);
        for (const [color, radius] of [['#291928', 5], ['#fbb83e', 3], ['#fff1a8', 1.5]]) {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.moveTo(x, top - (4 + radius * 1.6) * px);
            ctx.lineTo(x + radius * px, top - 4 * px);
            ctx.lineTo(x, top + (radius * 1.6 - 4) * px);
            ctx.lineTo(x - radius * px, top - 4 * px);
            ctx.fill();
        }
        // Shift vertical strips of the cloth, keeping the hoist fixed to the pole.
        const start = x - (dir > 0 ? img.width + 1 : -1) * px;
        for (let i = 0; i < img.width; i++) {
            const distance = dir > 0 ? img.width - i : i;
            const wave = Math.sin(time * 3.8 - distance * .16 + dir) * distance * .076;
            const left = Math.round(start + i * px);
            const right = Math.round(start + (i + 1) * px);
            ctx.drawImage(img, i, 0, 1, img.height, left, top + Math.round((wave + 2) * px),
                right - left, Math.round(img.height * px));
        }
    }

    formation(side, army, dir, lead, size, time, approach, force) {
        const img = this.sprites[`units/${army.unit}-${side}`];
        if (!img) return;
        const ctx = this.ctx;
        const { width: w, height: h } = ctx.canvas;
        // A token represents a group of units. Use fewer columns on small screens.
        const columns = clamp(Math.round(.39 * w / size), 3, 6);
        const tokens = Math.min(3 * columns, Math.ceil(army.count * columns / 50));
        const rows = Math.ceil(tokens / columns);
        const spacing = (w * .38 - size * .69) / (columns - .5);
        const marching = approach > 0 && approach < 1;
        for (let i = tokens - 1; i >= 0; i--) {
            const row = Math.floor(i / columns);
            const column = i % columns;
            const depth = rows === 3 ? row * .72 : row;
            const height = size * (i === 0 ? 1.12 : 1 - depth * .14);
            const width = height * img.width / img.height;
            const phase = time * (marching ? 17 : 2.9) + i * 2.1 + dir;
            const sway = Math.sin(phase) * (marching ? .048 : .012);
            const lunge = force * (i === 0 ? .16 : .06);
            const x = lead - dir * (column + (row % 2) * .5) * spacing + dir * size * lunge;
            const ground = h * .906 - depth * size * .38 + Math.sin(i * 4) * size * .02;
            const y = ground + size * (sway - Math.abs(lunge) * .45);
            ctx.fillStyle = '#12112163';
            ctx.beginPath();
            ctx.ellipse(x, ground, width * .41, height * .07, 0, 0, 2 * Math.PI);
            ctx.fill();
            ctx.drawImage(img, Math.round(x - width / 2), Math.round(y - height),
                Math.round(width), Math.round(height));
            if (i === 0 && army.queued) {
                this.spark(x, y - height * 1.1, size * (.057 + sway), '#ffeb72');
            }
        }
    }

    spark(x, y, r, color) {
        this.ctx.fillStyle = color;
        this.ctx.fillRect(x - r, y - r / 3, r * 2, r * .66);
        this.ctx.fillRect(x - r / 3, y - r, r * .66, r * 2);
    }

    impact(turn, x, h, size, age, settings) {
        const ctx = this.ctx;
        if (settings.motion && age < .35) {
            for (let i = 0; i < 10; i++) {
                const dx = Math.cos(i * 4) * size * age * 1.9;
                const dy = Math.sin(i * 4) * size * age * 1.4;
                this.spark(x + dx, h * .77 + dy, size * (.05 - age * .14), i % 2 ? '#fff' : '#ffcb46');
            }
        }
        if (!settings.numbers) return;
        ctx.textAlign = 'center';
        ctx.lineJoin = 'round';
        ctx.font = `${Math.round(size * .51)}px Jersey, monospace`;
        ctx.strokeStyle = '#101328';
        ctx.lineWidth = size * .075;
        for (const side of SIDES) {
            if (!turn[side].lost) continue;
            const loss = `-${turn[side].lost}`;
            const cx = x + (side === 'red' ? -1 : 1) * size;
            const cy = h * .89 - size * (1.2 + (settings.motion ? age * .47 : 0));
            ctx.fillStyle = side === 'red' ? '#ff8688' : '#8ecfff';
            ctx.strokeText(loss, cx, cy);
            ctx.fillText(loss, cx, cy);
        }
    }

    particles(w, h, time, field) {
        const ctx = this.ctx;
        const falling = ['mountain', 'plain', 'hill'].includes(field);
        ctx.fillStyle = weather[field];
        for (let i = 0; i < (falling ? 65 : 22); i++) {
            const x = ((i * .433 + time * .022) % 1) * w;
            const y = ((i * .312 + time * (falling ? .14 : .035)) % 1) * h;
            const size = h * (.005 + (i % 3) * .002);
            ctx.globalAlpha = .55 + Math.sin(time * 2 + i * 3) * .32;
            ctx.fillRect(x + Math.sin(time + i) * 6, y, size, size);
        }
        ctx.globalAlpha = 1;
    }
}
