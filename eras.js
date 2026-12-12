// Static game data: eras, unit templates, technologies, commanders, formations, battle types.
// All display names live in text.js so the engine stays language-neutral.

export const UNIT_KINDS = ['infantry', 'ranged', 'cavalry'];

// Order of battle: every army deploys as vanguard, two wings, main line, reserve.
// split = share of total soldiers per detachment; flankKind = the wing's arm.
export const DETACHMENT_IDS = ['vanguard', 'left', 'main', 'right', 'reserve'];

export const FORMATIONS = {
    balanced: {
        share: { infantry: .5, ranged: .3, cavalry: .2 }, speed: 1, defense: 1, melee: 1,
        split: { vanguard: .18, left: .12, main: .38, right: .12, reserve: .2 }, flankKind: 'cavalry',
    },
    wall: {
        share: { infantry: .75, ranged: .25, cavalry: 0 }, speed: .8, defense: 1.25, melee: 1,
        split: { vanguard: .18, left: .1, main: .44, right: .1, reserve: .18 }, flankKind: 'infantry',
    },
    skirmish: {
        share: { infantry: .4, ranged: .45, cavalry: .15 }, speed: 1.25, defense: .9, melee: .95,
        split: { vanguard: .26, left: .1, main: .3, right: .1, reserve: .24 }, flankKind: 'ranged',
    },
    wedge: {
        share: { infantry: .45, ranged: .2, cavalry: .35 }, speed: 1.15, defense: .85, melee: 1.2,
        split: { vanguard: .14, left: .18, main: .28, right: .18, reserve: .22 }, flankKind: 'cavalry',
    },
};

export const COMMANDERS = {
    vanguard: { command: 8, melee: 1.15, defense: 1, ranged: 1, orgReg: 1, moraleReg: 2.5, ammoSave: 0 },
    bastion: { command: 7, melee: 1, defense: 1.2, ranged: 1, orgReg: 3, moraleReg: 1.5, ammoSave: 0 },
    strategist: { command: 9, melee: 1, defense: 1.05, ranged: 1.18, orgReg: 1.5, moraleReg: 1.5, ammoSave: .3 },
};

export const BATTLE_TYPES = {
    field: { start: 95 },
    siege: { start: 105 },
    raid: { start: 65 },
};

// Unit stats: attack/defense are per-soldier fighting values, rate = shots per volley,
// range = paces at which the kind can fire, speed scales the march.
export const ERAS = [
    {
        id: 'ancient',
        units: {
            infantry: { attack: 10, defense: 9, range: 1, rate: 1, speed: 1 },
            ranged: { attack: 9, defense: 5, range: 32, rate: 2, speed: .95 },
            cavalry: { attack: 14, defense: 8, range: 1, rate: 1, speed: 1.5 },
        },
        techs: [
            { id: 'phalanx', mods: { defense: 1.2 } },
            { id: 'composite', mods: { ranged: 1.2, ammoMax: 1.15 } },
            { id: 'horseback', mods: { speed: 1.15, melee: 1.08 } },
        ],
    },
    {
        id: 'medieval',
        units: {
            infantry: { attack: 12, defense: 11, range: 1, rate: 1, speed: 1 },
            ranged: { attack: 11, defense: 6, range: 34, rate: 2, speed: .9 },
            cavalry: { attack: 17, defense: 10, range: 1, rate: 1, speed: 1.55 },
        },
        techs: [
            { id: 'plate', mods: { defense: 1.22, speed: .95 } },
            { id: 'longbow', mods: { ranged: 1.25, ammoMax: 1.1 } },
            { id: 'saddles', mods: { speed: 1.12, melee: 1.1 } },
        ],
    },
    {
        id: 'gunpowder',
        units: {
            infantry: { attack: 15, defense: 10, range: 1, rate: 1, speed: 1 },
            ranged: { attack: 16, defense: 6, range: 40, rate: 3, speed: .85 },
            cavalry: { attack: 18, defense: 11, range: 1, rate: 1, speed: 1.5 },
        },
        techs: [
            { id: 'volley', mods: { ranged: 1.2, firstVolley: true } },
            { id: 'carbine', mods: { melee: 1.12, speed: 1.08 } },
            { id: 'fieldworks', mods: { defense: 1.15, orgReg: 1 } },
        ],
    },
    {
        id: 'industrial',
        units: {
            infantry: { attack: 19, defense: 12, range: 1, rate: 1, speed: 1 },
            ranged: { attack: 24, defense: 7, range: 46, rate: 3, speed: .8 },
            cavalry: { attack: 21, defense: 13, range: 1, rate: 1, speed: 1.45 },
        },
        techs: [
            { id: 'trench', mods: { defense: 1.25, orgReg: 1.5 } },
            { id: 'rail', mods: { speed: 1.15, ranged: 1.1 } },
            { id: 'storm', mods: { melee: 1.15, moraleReg: 1 } },
        ],
    },
];

export const ERA_BY_ID = Object.fromEntries(ERAS.map(era => [era.id, era]));
export const TECH_IDS = Object.fromEntries(ERAS.map(era => [era.id, era.techs.map(tech => tech.id)]));

export function techMods(side) {
    const era = ERA_BY_ID[side.era];
    const mods = {};
    for (const id of side.techs ?? []) {
        const tech = era.techs.find(entry => entry.id === id);
        if (!tech) continue;
        for (const [key, value] of Object.entries(tech.mods)) {
            if (typeof value === 'boolean') mods[key] = value;
            else mods[key] = (mods[key] ?? 1) * value;
        }
    }
    return mods;
}

export function randomSetup(random = Math.random) {
    const pick = list => list[Math.floor(random() * list.length)];
    const army = () => ({
        era: pick(ERAS.map(era => era.id)),
        commander: pick(Object.keys(COMMANDERS)),
        formation: pick(Object.keys(FORMATIONS)),
        count: 160 + 20 * Math.floor(random() * 13),
        techs: [],
    });
    const red = army();
    const blue = army();
    for (const side of [red, blue]) {
        const pool = [...TECH_IDS[side.era]];
        side.techs = [pool.splice(Math.floor(random() * pool.length), 1)[0], pool.splice(Math.floor(random() * pool.length), 1)[0]];
    }
    return { type: pick(Object.keys(BATTLE_TYPES)), field: pick(['valley', 'plain', 'mountain', 'desert', 'hill', 'swamp']), red, blue };
}
