// Lines-of-battle simulation. Pure numbers: no DOM, no canvas, no viewport input.
import { BATTLE_TYPES, COMMANDERS, ERA_BY_ID, FORMATIONS, randomSetup, techMods, UNIT_KINDS } from './eras.js';

export { randomSetup };
export const SIDES = ['red', 'blue'];
export const STATS = ['morale', 'ammo', 'health', 'organization'];
export const MAX_ROUNDS = 60;

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const share = formation => FORMATIONS[formation].share;

function derive(side, type) {
    const era = ERA_BY_ID[side.era];
    const formation = FORMATIONS[side.formation];
    const commander = COMMANDERS[side.commander];
    const mods = techMods(side);
    const mix = formation.share;
    const melee = (mix.infantry * era.units.infantry.attack
        + mix.ranged * era.units.ranged.attack * .5
        + mix.cavalry * era.units.cavalry.attack)
        * (mods.melee ?? 1) * commander.melee * formation.melee;
    let defense = (mix.infantry * era.units.infantry.defense
        + mix.ranged * era.units.ranged.defense
        + mix.cavalry * era.units.cavalry.defense)
        * (mods.defense ?? 1) * commander.defense * formation.defense;
    if (type === 'siege' && side.role === 'defender') defense *= 1.55;
    const ranged = mix.ranged * era.units.ranged.attack * era.units.ranged.rate
        * (mods.ranged ?? 1) * commander.ranged;
    const speed = (mix.infantry * era.units.infantry.speed
        + mix.ranged * era.units.ranged.speed
        + mix.cavalry * era.units.cavalry.speed)
        * formation.speed * (mods.speed ?? 1) * 9;
    return {
        melee, defense, ranged, speed,
        range: era.units.ranged.range,
        maxAmmo: 100 * (mods.ammoMax ?? 1),
        shotCost: 10 * (1 - commander.ammoSave),
        orgReg: 1 + commander.orgReg * .7 + (mods.orgReg ?? 0),
        moraleReg: .5 + commander.moraleReg * .6 + (mods.moraleReg ?? 0),
        command: commander.command,
        firstVolley: Boolean(mods.firstVolley),
        share: mix,
    };
}

function buildSide(army, role, type) {
    const surprise = type === 'raid' && role === 'defender';
    const maxAmmo = 100 * (techMods(army).ammoMax ?? 1);
    return {
        era: army.era,
        commander: army.commander,
        formation: army.formation,
        techs: [...army.techs],
        role,
        count: army.count,
        morale: surprise ? 55 : 70,
        organization: surprise ? 55 : 80,
        health: 100,
        ammo: maxAmmo * (type === 'raid' && role === 'attacker' ? .7 : 1),
        maxAmmo,
        queued: false,
        cooldown: 0,
        routed: false,
    };
}

function losses(target, power, defense, luck, scale, cap) {
    const ratio = power * luck * scale / (defense + 20);
    return clamp(Math.round(target.count * ratio), 0, Math.ceil(target.count * cap));
}

export class War {
    constructor(setup = randomSetup()) {
        this.type = BATTLE_TYPES[setup.type] ? setup.type : 'field';
        this.field = setup.field;
        this.phase = 'ready';
        this.winner = null;
        this.log = [];
        this.distance = BATTLE_TYPES[this.type].start;
        this.red = buildSide(setup.red, 'attacker', this.type);
        this.blue = buildSide(setup.blue, 'defender', this.type);
    }

    get round() {
        return this.log.length;
    }

    get redShare() {
        if (this.winner === 'draw') return 50;
        if (this.winner) return this.winner === 'red' ? 100 : 0;
        const percent = Math.round(100 * this.red.count / (this.red.count + this.blue.count));
        return clamp(percent, 1, 99);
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

        const turn = {
            round: this.round + 1,
            phase: 'maneuver',
            distance: this.distance,
            contact: false,
            initiative: null,
            ranged: { red: 0, blue: 0 },
            casualties: { red: 0, blue: 0 },
            deserters: { red: 0, blue: 0 },
            notes: [],
            stats: null,
        };
        const before = { red: this.red.count, blue: this.blue.count };
        const stats = { red: derive(this.red, this.type), blue: derive(this.blue, this.type) };

        // Command presence decides who dictates the tempo this round.
        if (stats.red.command !== stats.blue.command) {
            turn.initiative = stats.red.command > stats.blue.command ? 'red' : 'blue';
            turn.notes.push({ code: 'initiative', side: turn.initiative });
        }

        // Movement: both lines close unless the defender holds fortifications.
        const orgMove = army => .55 + .45 * army.organization / 100;
        const raidAttacker = this.type === 'raid' && this.round === 0 ? 1.25 : 1;
        const redMove = stats.red.speed * orgMove(this.red) * raidAttacker;
        const blueHold = this.type === 'siege' || (this.type === 'raid' && this.round === 0);
        const blueMove = blueHold ? 0 : stats.blue.speed * orgMove(this.blue);
        if (blueHold) turn.notes.push({ code: this.type === 'siege' ? 'hold' : 'surprised', side: 'blue' });
        this.distance = Math.max(0, this.distance - redMove - blueMove);
        turn.distance = this.distance;

        // Ranged phase: simultaneous volleys while ammunition lasts.
        const canFire = (side, stats_) => {
            const army = this[side];
            if (army.ammo <= 0 || stats_.share.ranged <= 0) return false;
            const reach = stats_.range * (stats_.firstVolley && turn.round === 1 ? 1.6 : 1);
            return this.distance <= reach || (turn.round === 1 && this.type === 'raid' && side === 'red');
        };
        const queued = { red: this.red.queued, blue: this.blue.queued };
        const fired = { red: canFire('red', stats.red), blue: canFire('blue', stats.blue) };
        const power = {};
        for (const side of SIDES) {
            if (!fired[side]) continue;
            const army = this[side];
            army.ammo = Math.max(0, army.ammo - stats[side].shotCost);
            power[side] = stats[side].ranged
                * (.6 + .4 * army.organization / 100)
                * (.6 + .4 * army.morale / 100)
                * (queued[side] ? 1.75 : 1)
                * (turn.initiative === side ? 1.06 : 1);
            turn.ranged[side] = Math.round(power[side]);
            turn.notes.push({ code: 'volley', side });
        }
        if (fired.red || fired.blue) turn.phase = 'volley';
        for (const side of SIDES) {
            const other = side === 'red' ? 'blue' : 'red';
            if (!fired[other]) continue;
            const assault = this.type === 'siege' && side === 'red' ? 1.25 : 1;
            const taken = losses(this[side], power[other], stats[side].defense
                * (queued[side] ? 1.7 : 1)
                * (.7 + .3 * this[side].health / 100)
                * (.55 + .45 * this[side].organization / 100),
            random(), .16 * assault, .12);
            this[side].count -= taken;
            turn.casualties[side] += taken;
        }

        // Melee phase when the lines meet.
        if (this.distance === 0) {
            turn.contact = true;
            turn.phase = 'melee';
            turn.notes.push({ code: 'melee' });
            const meleePower = side => stats[side].melee
                * (.7 + .3 * this[side].health / 100)
                * (.55 + .45 * this[side].organization / 100)
                * (.6 + .4 * this[side].morale / 100)
                * (queued[side] ? 1.75 : 1)
                * (turn.initiative === side ? 1.06 : 1);
            const guard = side => stats[side].defense
                * (queued[side] ? 1.7 : 1)
                * (.7 + .3 * this[side].health / 100)
                * (.55 + .45 * this[side].organization / 100)
                * (.6 + .4 * this[side].morale / 100);
            const hits = {};
            for (const side of SIDES) hits[side] = meleePower(side);
            for (const side of SIDES) {
                const other = side === 'red' ? 'blue' : 'red';
                const assault = this.type === 'siege' && side === 'red' ? 1.25 : 1;
                const taken = losses(this[side], hits[other], guard(side), random(), .15 * assault, .18);
                this[side].count -= taken;
                turn.casualties[side] += taken;
            }
        }

        // Post-round conditioning: morale, organization, ammunition pressure, health.
        for (const side of SIDES) {
            const army = this[side];
            const stats_ = stats[side];
            const lost = before[side] - army.count;
            const lossFrac = before[side] ? lost / before[side] : 0;
            army.health -= turn.contact ? 2.2 : .8;
            army.health = clamp(army.health, 15, 100);
            const fatigue = this.type === 'siege' ? (side === 'blue' ? 2.5 : 3.5) : 1.5;
            army.organization -= lossFrac * 65 + fatigue;
            army.organization += stats_.orgReg;
            army.morale -= lossFrac * 100
                + (army.ammo <= 0 && stats_.share.ranged > 0 ? 2.5 : 0)
                + (turn.contact ? 3 : 0)
                + (this.type === 'siege' && side === 'blue' ? 1.5 : 0)
                + (100 - army.health) / 25;
            army.morale += stats_.moraleReg + army.organization / 60;
            army.organization = clamp(army.organization, 0, 100);
            army.morale = clamp(army.morale, 0, 100);
            if (army.ammo <= 0 && stats_.share.ranged > 0 && !turn.notes.some(note => note.code === 'ammoOut' && note.side === side)) {
                turn.notes.push({ code: 'ammoOut', side });
            }
            // Desertion accelerates once faith collapses.
            if (army.morale < 30 && army.count > 0) {
                const desert = Math.round(army.count * (30 - army.morale) / 600);
                army.count -= desert;
                turn.deserters[side] = desert;
                if (desert) turn.notes.push({ code: 'deserter', side });
            }
        }

        for (const side of SIDES) {
            const army = this[side];
            if (!army.routed && (army.morale <= 0 || army.organization <= 0)) {
                army.routed = true;
                turn.notes.push({ code: 'rout', side });
            }
        }

        // Settle boosts: queued pushes are spent on this round.
        for (const side of SIDES) {
            const army = this[side];
            if (queued[side]) {
                turn.notes.push({ code: side === 'red' ? 'boostAttack' : 'boostDefend', side });
                army.cooldown = 3;
            } else {
                army.cooldown = Math.max(0, army.cooldown - 1);
            }
            army.queued = false;
        }

        // Winner: a broken line, an annihilated line, or the round limit.
        const broken = { red: this.red.routed || this.red.count <= 0, blue: this.blue.routed || this.blue.count <= 0 };
        if (broken.red || broken.blue) {
            this.phase = 'finished';
            if (broken.red && broken.blue) this.winner = 'draw';
            else this.winner = broken.red ? 'blue' : 'red';
            turn.phase = 'break';
        } else if (turn.round >= MAX_ROUNDS) {
            this.phase = 'finished';
            const score = army => army.count + army.morale + army.organization;
            const diff = score(this.red) - score(this.blue);
            this.winner = Math.abs(diff) < 6 ? 'draw' : diff > 0 ? 'red' : 'blue';
            turn.phase = 'break';
            turn.notes.push({ code: 'time' });
        }

        turn.stats = {
            red: this.snapshot('red'),
            blue: this.snapshot('blue'),
        };
        this.log.push(turn);
        return turn;
    }

    snapshot(side) {
        const army = this[side];
        return {
            count: army.count,
            morale: Math.round(army.morale),
            ammo: Math.round(army.ammo),
            health: Math.round(army.health),
            organization: Math.round(army.organization),
            cooldown: army.cooldown,
            routed: army.routed,
        };
    }

    activeSetup() {
        return {
            type: this.type,
            field: this.field,
            red: this.pack('red'),
            blue: this.pack('blue'),
        };
    }

    pack(side) {
        const army = this[side];
        return {
            era: army.era,
            commander: army.commander,
            formation: army.formation,
            count: army.count,
            techs: [...army.techs],
        };
    }
}

export { share as formationShare, UNIT_KINDS };
