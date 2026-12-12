// Battle rules are independent of the canvas, screen size and playback speed.
export const SIDES = ['red', 'blue'];
export const TIERS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
export const UNITS = { guard: 1.2, knight: 1.6, paladin: 2.0 };
export const FIELDS = {
    valley: 'castle',
    plain: 'town',
    mountain: 'castle',
    desert: 'town',
    hill: 'village',
    swamp: 'village',
};
export const SPECIALISTS = { castle: 'knight', town: 'paladin', village: 'guard' };
export const COOLDOWN = 3;
export const DEFAULT_SETUP = {
    field: 'valley',
    red: { count: 100, unit: 'knight', tier: 3 },
    blue: { count: 100, unit: 'knight', tier: 3 },
};

export function randomSetup(random = Math.random) {
    const pick = list => list[Math.floor(random() * list.length)];
    const army = () => ({
        unit: pick(Object.keys(UNITS)),
        tier: 1 + Math.floor(random() * TIERS.length),
        count: 60 + 5 * Math.floor(random() * 17),
    });
    return { field: pick(Object.keys(FIELDS)), red: army(), blue: army() };
}

function roll(army, field, random) {
    const troops = 45 + 0.35 * army.count;
    const experience = 1 + (army.tier - 1) * 0.05;
    const terrain = SPECIALISTS[FIELDS[field]] === army.unit ? 1.15 : 1;
    const boost = army.queued ? 1.75 : 1;
    const luck = 0.45 + random() * 1.1;
    return Math.round(troops * UNITS[army.unit] * experience * terrain * boost * luck);
}

export class Battle {
    constructor(setup = DEFAULT_SETUP) {
        this.field = setup.field;
        this.phase = 'ready';
        this.winner = null;
        this.log = [];
        for (const side of SIDES) {
            this[side] = { ...setup[side], queued: false, cooldown: 0 };
        }
    }

    get round() {
        return this.log.length;
    }

    get redShare() {
        if (this.winner === 'draw') return 50;
        if (this.winner) return this.winner === 'red' ? 100 : 0;
        // Rounding must never show a knockout while both armies still have units.
        const percent = Math.round(100 * this.red.count / (this.red.count + this.blue.count));
        return Math.max(1, Math.min(99, percent));
    }

    togglePlay() {
        if (this.phase === 'finished') return;
        this.phase = this.phase === 'running' ? 'paused' : 'running';
    }

    toggleBoost(side) {
        const army = this[side];
        if (this.phase === 'finished' || army.cooldown > 0) return;
        army.queued = !army.queued;
    }

    advance(random = Math.random) {
        if (this.phase !== 'running') return;

        const turn = { round: this.round + 1 };
        for (const side of SIDES) {
            const army = this[side];
            turn[side] = { power: roll(army, this.field, random), boosted: army.queued, lost: 0 };
            army.cooldown = army.queued ? COOLDOWN : Math.max(0, army.cooldown - 1);
            army.queued = false;
        }

        // Both rolls use the same pre-round state. Even ties progress the match.
        const difference = turn.red.power - turn.blue.power;
        if (difference === 0) {
            turn.red.lost = turn.blue.lost = 3;
        } else {
            const winner = difference > 0 ? 'red' : 'blue';
            const loser = difference > 0 ? 'blue' : 'red';
            const margin = Math.abs(difference) / turn[winner].power;
            turn[loser].lost = 3 + Math.round(margin * 6) + (turn[winner].boosted ? 2 : 0);
        }

        for (const side of SIDES) {
            turn[side].lost = Math.min(this[side].count, turn[side].lost);
            this[side].count -= turn[side].lost;
        }
        this.log.push(turn);

        if (!this.red.count || !this.blue.count) {
            this.phase = 'finished';
            if (this.red.count) this.winner = 'red';
            else if (this.blue.count) this.winner = 'blue';
            else this.winner = 'draw';
        }
        return turn;
    }
}
