// Grand-battle lines-of-battle simulation. Pure numbers: no DOM, no canvas.
// Each army deploys an order of battle — vanguard, two wings, main line and a
// reserve — that maneuvers and fights per sector (left / center / right).
import { BATTLE_TYPES, COMMANDERS, DETACHMENT_IDS, ERA_BY_ID, FORMATIONS, randomSetup, techMods, UNIT_KINDS } from './eras.js';

export { randomSetup, DETACHMENT_IDS };
export const SIDES = ['red', 'blue'];
export const STATS = ['morale', 'ammo', 'health', 'organization'];
export const MAX_ROUNDS = 60;

// Deployment geometry, in meters. The battle axis is X (red west, blue east);
// Z is the frontage. Wings sit wide, the vanguard leads, the reserve waits.
export const DEPLOY = {
    flankZ: 46,
    lead: 14,
    back: 20,
    meleeRange: 5.5,
};

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const roleOf = id => (id === 'vanguard' || id === 'main' || id === 'reserve' ? id : 'flank');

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
    if (type === 'siege' && side.role === 'defender') defense *= 1.75;
    const ranged = mix.ranged * era.units.ranged.attack * era.units.ranged.rate
        * (mods.ranged ?? 1) * commander.ranged;
    const speed = (mix.infantry * era.units.infantry.speed
        + mix.ranged * era.units.ranged.speed
        + mix.cavalry * era.units.cavalry.speed)
        * formation.speed * (mods.speed ?? 1) * 9;
    return {
        melee, defense, ranged, speed,
        range: era.units.ranged.range * (type === 'siege' && side.role === 'defender' ? 1.3 : 1),
        maxAmmo: 100 * (mods.ammoMax ?? 1),
        shotCost: 10 * (1 - commander.ammoSave),
        orgReg: 1 + commander.orgReg * .7 + (mods.orgReg ?? 0),
        moraleReg: .5 + commander.moraleReg * .6 + (mods.moraleReg ?? 0),
        command: commander.command,
        firstVolley: Boolean(mods.firstVolley),
        share: mix,
    };
}

function buildSide(army, role, type, sideSign) {
    const formation = FORMATIONS[army.formation];
    const split = formation.split;
    const dir = -sideSign; // toward the enemy
    const surprise = type === 'raid' && role === 'defender';
    const maxAmmo = 100 * (techMods(army).ammoMax ?? 1);
    const center = sideSign * BATTLE_TYPES[type].start / 2;

    // Round the split so the detachments always sum to the exact army size.
    const counts = {};
    let assigned = 0;
    for (const id of DETACHMENT_IDS.slice(0, -1)) {
        counts[id] = Math.max(1, Math.round(army.count * split[id]));
        assigned += counts[id];
    }
    counts.reserve = Math.max(1, army.count - assigned);

    const detachments = DETACHMENT_IDS.map(id => {
        const flank = roleOf(id) === 'flank';
        const det = {
            id,
            role: roleOf(id),
            kind: flank ? formation.flankKind : 'mixed',
            count: counts[id],
            maxCount: counts[id],
            cohesion: 100,
            x: 0,
            z: 0,
            engaged: false,
            broken: false,
            committed: false,
            state: id === 'reserve' ? 'held' : 'advancing',
        };
        if (id === 'vanguard') {
            det.x = center + dir * DEPLOY.lead;
        } else if (id === 'main') {
            det.x = center;
        } else if (id === 'reserve') {
            det.x = center - dir * DEPLOY.back;
        } else {
            det.x = center + dir * DEPLOY.lead;
            det.z = id === 'left' ? -DEPLOY.flankZ : DEPLOY.flankZ;
        }
        return det;
    });

    return {
        era: army.era,
        commander: army.commander,
        formation: army.formation,
        techs: [...army.techs],
        role,
        detachments,
        morale: surprise ? 55 : 70,
        organization: surprise ? 55 : 80,
        health: 100,
        ammo: maxAmmo * (type === 'raid' && role === 'attacker' ? .7 : 1),
        maxAmmo,
        maxCount: army.count,
        queued: false,
        cooldown: 0,
        routed: false,
        get count() {
            return this.detachments.reduce((sum, det) => sum + det.count, 0);
        },
        get main() {
            return this.detachments.find(det => det.id === 'main');
        },
        get reserve() {
            return this.detachments.find(det => det.id === 'reserve');
        },
        get vanguard() {
            return this.detachments.find(det => det.id === 'vanguard');
        },
        get left() {
            return this.detachments.find(det => det.id === 'left');
        },
        get right() {
            return this.detachments.find(det => det.id === 'right');
        },
    };
}

const membersOf = (side, sector) => side.detachments.filter(det => {
    if (det.broken || det.count <= 0) return false;
    if (sector === 'center') return det.id === 'vanguard' || det.id === 'main' || (det.id === 'reserve' && det.committed);
    return det.id === sector;
});

const weight = members => members.reduce((sum, det) => sum + det.count, 0);

function frontGap(redMembers, blueMembers) {
    // Distance between the leading files of both sides — the line that fights.
    const redFront = Math.max(...redMembers.map(det => det.x));
    const blueFront = Math.min(...blueMembers.map(det => det.x));
    return blueFront - redFront;
}

function sectorRep(members) {
    const total = weight(members) || 1;
    let x = 0;
    let z = 0;
    for (const det of members) {
        x += det.x * det.count;
        z += det.z * det.count;
    }
    return { x: x / total, z: z / total, count: total };
}

function rangedShareOf(army, members) {
    const formation = FORMATIONS[army.formation];
    const total = weight(members) || 1;
    let shooters = 0;
    for (const det of members) {
        const share = det.kind === 'ranged' ? 1 : det.kind === 'mixed' ? formation.share.ranged : 0;
        shooters += det.count * share;
    }
    return shooters / total;
}

function distribute(members, losses) {
    const alive = members.filter(det => det.count > 0);
    const total = alive.reduce((sum, det) => sum + det.count, 0);
    if (!total || losses <= 0) return 0;
    losses = Math.min(losses, total);
    let applied = 0;
    for (let i = 0; i < alive.length; i++) {
        const det = alive[i];
        const part = Math.min(det.count,
            i === alive.length - 1 ? losses - applied : Math.round(losses * det.count / total));
        if (part <= 0) continue;
        det.count -= part;
        applied += part;
    }
    return applied;
}

function drain(side, amount) {
    return distribute(side.detachments, amount);
}

function sectorCohesionFactor(members) {
    const total = weight(members) || 1;
    let sum = 0;
    for (const det of members) sum += det.count * (.6 + .4 * det.cohesion / 100);
    return sum / total;
}

function casualtyRatio(power, defense, luck, scale) {
    return power * luck * scale / (defense + 20);
}

function marchSpeed(stats, army, held) {
    if (held) return 0;
    return stats.speed * (.55 + .45 * army.organization / 100);
}

export class War {
    constructor(setup = randomSetup()) {
        this.type = BATTLE_TYPES[setup.type] ? setup.type : 'field';
        this.field = setup.field;
        this.phase = 'ready';
        this.winner = null;
        this.log = [];
        this.red = buildSide(setup.red, 'attacker', this.type, -1);
        this.blue = buildSide(setup.blue, 'defender', this.type, 1);
    }

    get round() {
        return this.log.length;
    }

    get distance() {
        return this.blue.main.x - this.red.main.x;
    }

    get redShare() {
        if (this.winner === 'draw') return 50;
        if (this.winner) return this.winner === 'red' ? 100 : 0;
        const total = this.red.count + this.blue.count;
        return clamp(Math.round(100 * this.red.count / (total || 1)), 1, 99);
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
        for (const side of SIDES) {
            for (const det of this[side].detachments) det.engaged = false;
        }

        // Command presence decides who dictates the tempo this round.
        if (stats.red.command !== stats.blue.command) {
            turn.initiative = stats.red.command > stats.blue.command ? 'red' : 'blue';
            turn.notes.push({ code: 'initiative', side: turn.initiative });
        }

        // ---- maneuver ------------------------------------------------------
        const held = {
            red: false,
            blue: this.type === 'siege' || (this.type === 'raid' && turn.round === 1),
        };
        if (held.blue) turn.notes.push({ code: this.type === 'siege' ? 'hold' : 'surprised', side: 'blue' });
        const raidAttacker = this.type === 'raid' && turn.round === 1 ? 1.25 : 1;

        for (const side of SIDES) {
            const army = this[side];
            const dir = side === 'red' ? 1 : -1;
            const base = marchSpeed(stats[side], army, held[side]) * (side === 'red' ? raidAttacker : 1);
            for (const det of army.detachments) {
                if (det.broken) {
                    det.state = 'fleeing';
                    det.x -= dir * Math.max(7, base) * 1.4;
                    const bleed = Math.ceil(det.count * .18);
                    det.count -= bleed;
                    turn.deserters[side] += bleed;
                    continue;
                }
                if (det.id === 'reserve') {
                    // The reserve is held until committed, then brought forward.
                    if (det.committed && !held[side]) {
                        const main = army.main;
                        const target = main.x - dir * 7;
                        const step = Math.max(4, base * 1.1);
                        det.x += clamp(target - det.x, -step, step);
                        det.state = Math.abs(target - det.x) < 5 ? 'advancing' : 'marching';
                    } else {
                        det.state = 'held';
                    }
                    continue;
                }
                // The center moves as one block; only the wings sweep faster.
                let mult = 1;
                if (det.role === 'flank') mult = det.kind === 'cavalry' ? 1.4 : 1.15;
                det.x += dir * base * mult;
                det.state = 'advancing';
            }
        }

        // Reserve commits once the main line bends or the army is worn down.
        for (const side of SIDES) {
            const army = this[side];
            const reserve = army.reserve;
            const main = army.main;
            if (!reserve.committed && !reserve.broken && reserve.count > 0
                && (main.cohesion < 45 || army.count < army.maxCount * .7)) {
                reserve.committed = true;
                reserve.state = 'marching';
                turn.notes.push({ code: 'reserve', side });
            }
        }

        // Lines lock at contact: sectors can close to melee range but never
        // pass through each other (broken detachments flee out of the way).
        for (const sector of ['left', 'center', 'right']) {
            const redMembers = membersOf(this.red, sector);
            const blueMembers = membersOf(this.blue, sector);
            if (!redMembers.length || !blueMembers.length) continue;
            const gap = frontGap(redMembers, blueMembers);
            if (gap >= DEPLOY.meleeRange) continue;
            const shift = (DEPLOY.meleeRange - gap) / 2;
            for (const det of redMembers) det.x -= shift;
            for (const det of blueMembers) det.x += shift;
        }

        // ---- sectors: volleys and melee ------------------------------------
        const queued = { red: this.red.queued, blue: this.blue.queued };
        const totals = { red: this.red.count || 1, blue: this.blue.count || 1 };
        let anyVolley = false;
        let anyMelee = false;

        for (const sector of ['left', 'center', 'right']) {
            const members = { red: membersOf(this.red, sector), blue: membersOf(this.blue, sector) };
            const rep = { red: sectorRep(members.red), blue: sectorRep(members.blue) };
            if (!rep.red.count || !rep.blue.count) continue;
            const pairDistance = Math.max(0, frontGap(members.red, members.blue));

            // Ranged phase — volleys while ammunition lasts.
            const fired = {};
            for (const side of SIDES) {
                const other = side === 'red' ? 'blue' : 'red';
                const army = this[side];
                const shooters = rangedShareOf(army, members[side]);
                if (army.ammo <= 0 || shooters <= 0 || !rep[other].count) continue;
                const reach = stats[side].range * (stats[side].firstVolley && turn.round === 1 ? 1.6 : 1);
                const surpriseShot = turn.round === 1 && this.type === 'raid' && side === 'red';
                if (pairDistance > reach && !surpriseShot) continue;
                fired[side] = true;
                anyVolley = true;
                army.ammo = Math.max(0, army.ammo - stats[side].shotCost);
                const totalShooters = Math.max(1, (stats[side].share.ranged || .0001) * totals[side]);
                const fireShare = (rep[side].count * shooters) / totalShooters;
                const power = stats[side].ranged * fireShare
                    * (.6 + .4 * army.organization / 100)
                    * (.6 + .4 * army.morale / 100)
                    * (queued[side] ? 1.75 : 1)
                    * (turn.initiative === side ? 1.06 : 1);
                turn.ranged[side] += Math.round(power);
                turn.notes.push({ code: 'volley', side });
                turn.volleyPower ??= { red: 0, blue: 0 };
                turn.volleyPower[side] += power;
            }
            for (const side of SIDES) {
                if (!fired[side]) continue;
                const other = side === 'red' ? 'blue' : 'red';
                const assault = this.type === 'siege' && side === 'red' ? 1.25 : 1;
                const guard = stats[other].defense
                    * (queued[other] ? 1.7 : 1)
                    * (.7 + .3 * this[other].health / 100)
                    * (.55 + .45 * this[other].organization / 100)
                    * sectorCohesionFactor(members[other]);
                const taken = Math.round(rep[other].count
                    * casualtyRatio(turn.volleyPower[side], guard, random(), .3 * assault));
                const cap = Math.ceil(rep[other].count * .16);
                turn.casualties[other] += distribute(members[other], Math.min(taken, cap));
            }

            // Melee phase when the sectors collide.
            if (pairDistance > DEPLOY.meleeRange) continue;
            anyMelee = true;
            turn.contact = true;
            for (const det of members.red) {
                det.engaged = true;
                det.state = 'engaged';
            }
            for (const det of members.blue) {
                det.engaged = true;
                det.state = 'engaged';
            }

            const flankControl = (side, other) => {
                if (sector !== 'left' && sector !== 'right') return false;
                const enemyWing = members[other].find(det => det.role === 'flank');
                const enemyCenterEngaged = membersOf(this[other], 'center').some(det => det.engaged);
                return Boolean(enemyWing && enemyWing.cohesion < 40 && enemyCenterEngaged);
            };

            const power = side => {
                const other = side === 'red' ? 'blue' : 'red';
                const share = rep[side].count / totals[side];
                const roleMod = members[side].some(det => det.id === 'vanguard') ? 1.1 : 1;
                return stats[side].melee * share * roleMod
                    * (.7 + .3 * this[side].health / 100)
                    * (.55 + .45 * this[side].organization / 100)
                    * (.6 + .4 * this[side].morale / 100)
                    * (queued[side] ? 1.75 : 1)
                    * (turn.initiative === side ? 1.06 : 1)
                    * (flankControl(side, other) ? 1.3 : 1)
                    * (this.type === 'siege' && side === 'red' ? 1.25 : 1);
            };
            const guard = side => stats[side].defense
                * (queued[side] ? 1.7 : 1)
                * (.7 + .3 * this[side].health / 100)
                * (.55 + .45 * this[side].organization / 100)
                * (.6 + .4 * this[side].morale / 100)
                * sectorCohesionFactor(members[side]);

            for (const side of SIDES) {
                const other = side === 'red' ? 'blue' : 'red';
                const taken = Math.round(rep[other].count * casualtyRatio(power(side), guard(other), random(), .27));
                const cap = Math.ceil(rep[other].count * .24);
                turn.casualties[other] += distribute(members[other], Math.min(taken, cap));
            }
            if (flankControl('red', 'blue') || flankControl('blue', 'red')) {
                turn.notes.push({ code: 'flank', side: flankControl('red', 'blue') ? 'red' : 'blue' });
            }
        }
        if (anyMelee) turn.phase = 'melee';
        else if (anyVolley) turn.phase = 'volley';
        if (anyMelee) turn.notes.push({ code: 'melee' });

        // ---- cohesion, conditioning, breaks --------------------------------
        for (const side of SIDES) {
            const army = this[side];
            const lost = before[side] - army.count;
            const lossFrac = before[side] ? lost / before[side] : 0;

            for (const det of army.detachments) {
                if (det.broken) continue;
                const worn = det.maxCount ? (det.maxCount - det.count) / det.maxCount : 0;
                det.cohesion -= worn * 40 + (det.engaged ? 6 : -3);
                det.cohesion = clamp(det.cohesion, 0, 100);
                if (det.cohesion <= 0) {
                    det.broken = true;
                    det.state = 'fleeing';
                    const fled = Math.round(det.count * .35);
                    det.count -= fled;
                    turn.deserters[side] += fled;
                    turn.notes.push({ code: 'broke', side, det: det.id });
                    army.morale -= 8;
                }
            }

            army.health -= turn.contact ? 2.2 : .8;
            army.health = clamp(army.health, 15, 100);
            const fatigue = this.type === 'siege' ? (side === 'blue' ? 2.5 : 3.5) : 1.5;
            army.organization -= lossFrac * 65 + fatigue;
            army.organization += stats[side].orgReg;
            army.morale -= lossFrac * 100
                + (army.ammo <= 0 && stats[side].share.ranged > 0 ? 2.5 : 0)
                + (turn.contact ? 3 : 0)
                + 0 * (this.type === 'siege' && side === 'blue' ? 1 : 0)
                + (100 - army.health) / 25;
            army.morale += stats[side].moraleReg + army.organization / 60;
            army.organization = clamp(army.organization, 0, 100);
            army.morale = clamp(army.morale, 0, 100);

            if (army.ammo <= 0 && stats[side].share.ranged > 0
                && !turn.notes.some(note => note.code === 'ammoOut' && note.side === side)) {
                turn.notes.push({ code: 'ammoOut', side });
            }
            if (army.morale < 30 && army.count > 0) {
                const desert = Math.round(army.count * (30 - army.morale) / 600);
                drain(army, desert);
                turn.deserters[side] += desert;
                if (desert) turn.notes.push({ code: 'deserter', side });
            }
            if (!army.routed && (army.morale <= 0 || army.organization <= 0)) {
                army.routed = true;
                turn.notes.push({ code: 'rout', side });
                for (const det of army.detachments) {
                    if (det.count > 0 && !det.broken) {
                        det.broken = true;
                        det.state = 'fleeing';
                    }
                }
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

        turn.distance = this.distance;

        // Winner: a broken army, an annihilated army, or the round limit.
        const broken = {
            red: this.red.routed || this.red.count <= 0,
            blue: this.blue.routed || this.blue.count <= 0,
        };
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
            detachments: army.detachments.map(det => ({
                id: det.id,
                count: det.count,
                maxCount: det.maxCount,
                cohesion: Math.round(det.cohesion),
                state: det.state,
            })),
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
            count: army.maxCount,
            techs: [...army.techs],
        };
    }
}

export { UNIT_KINDS };
