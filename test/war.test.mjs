import assert from 'node:assert/strict';
import test from 'node:test';

import { ERAS, FORMATIONS, COMMANDERS, BATTLE_TYPES, TECH_IDS, randomSetup, techMods } from '../eras.js';
import { MAX_ROUNDS, SIDES, War } from '../war.js';

const mulberry32 = seed => () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
};

const army = (overrides = {}) => ({
    era: 'medieval', commander: 'vanguard', formation: 'balanced',
    count: 100, techs: ['plate', 'longbow'], ...overrides,
});
const setup = (overrides = {}) => ({
    type: 'field', field: 'valley', red: army(), blue: army(), ...overrides,
});
const run = (war, seed = 7) => {
    const random = mulberry32(seed);
    war.togglePlay();
    while (war.phase !== 'finished' && war.round < MAX_ROUNDS + 5) war.advance(random);
    return war;
};

test('a war starts ready, does not advance while paused, and terminates', () => {
    const war = new War(setup());
    assert.equal(war.phase, 'ready');
    assert.equal(war.round, 0);
    assert.equal(war.winner, null);
    assert.equal(war.redShare, 50);
    assert.equal(war.advance(() => .5), undefined);

    run(war);
    assert.equal(war.phase, 'finished');
    assert.ok(['red', 'blue', 'draw'].includes(war.winner));
    assert.ok(war.round <= MAX_ROUNDS);
});

test('identical setups and seeds produce identical turns without any viewport input', () => {
    const first = new War(setup());
    const second = new War(setup());
    const turnsA = [];
    const turnsB = [];
    for (const [war, turns] of [[first, turnsA], [second, turnsB]]) {
        const random = mulberry32(42);
        war.togglePlay();
        for (let i = 0; i < 12; i++) turns.push(war.advance(random));
    }
    assert.deepEqual(turnsA, turnsB);
});

test('casualties, statistics and routing are numeric and bounded', () => {
    const war = new War(setup({
        red: army({ era: 'ancient', formation: 'wall', techs: ['phalanx', 'composite'] }),
        blue: army({ era: 'industrial', formation: 'wedge', techs: ['storm', 'trench'], commander: 'bastion' }),
    }));
    run(war, 3);
    assert.equal(war.phase, 'finished');
    assert.equal(war.winner, 'blue');
    assert.equal(war.blue.routed, false);
    for (const side of SIDES) {
        assert.ok(war[side].count >= 0);
        assert.ok(war[side].morale >= 0 && war[side].morale <= 100);
        assert.ok(war[side].organization >= 0 && war[side].organization <= 100);
        assert.ok(war[side].health >= 15 && war[side].health <= 100);
        assert.ok(war[side].ammo >= 0);
    }
    assert.ok(war.red.routed || war.red.count === 0);
});

test('volleys consume ammunition and stop at zero', () => {
    const war = new War(setup({
        red: army({ formation: 'skirmish', techs: ['composite'] }),
        blue: army({ formation: 'skirmish', techs: ['composite'] }),
    }));
    const random = mulberry32(11);
    war.togglePlay();
    let sawVolley = false;
    let sawDry = false;
    let redDry = false;
    for (let i = 0; i < 40 && war.phase !== 'finished'; i++) {
        if (war.red.ammo === 0) redDry = true;
        const turn = war.advance(random);
        if (turn.ranged.red || turn.ranged.blue) sawVolley = true;
        if (turn.notes.some(note => note.code === 'ammoOut')) sawDry = true;
        assert.ok(war.red.ammo >= 0 && war.red.ammo <= war.red.maxAmmo);
        assert.ok(war.blue.ammo >= 0 && war.blue.ammo <= war.blue.maxAmmo);
        if (redDry) assert.equal(turn.ranged.red, 0, 'a dry side must not fire again');
    }
    assert.ok(sawVolley, 'expected at least one volley');
    assert.ok(sawDry, 'expected ammunition to run out');
});

test('commanders change initiative and ranged output', () => {
    const strategist = new War(setup({ red: army({ commander: 'strategist' }) }));
    const vanguard = new War(setup());
    strategist.togglePlay();
    vanguard.togglePlay();
    const turnA = strategist.advance(mulberry32(5));
    const turnB = vanguard.advance(mulberry32(5));
    assert.equal(turnA.initiative, 'red');
    assert.equal(turnB.initiative, null);

    const ranged = new War(setup({ red: army({ commander: 'strategist', formation: 'skirmish' }), blue: army({ commander: 'bastion', formation: 'skirmish' }) }));
    ranged.togglePlay();
    ranged.advance(mulberry32(6)); // close to firing range
    const volley = ranged.advance(mulberry32(6));
    assert.ok(volley.ranged.red > 0, 'strategist should fire a strong volley');
});

test('eras, technologies and formations change derived power', () => {
    const ancient = new War(setup({ red: army({ era: 'ancient', techs: ['composite'] }) }));
    const industrial = new War(setup({ red: army({ era: 'industrial', techs: ['rail'] }) }));
    ancient.togglePlay();
    industrial.togglePlay();
    const ancientTurn = ancient.advance(mulberry32(2));
    const industrialTurn = industrial.advance(mulberry32(2));
    // Industrial ranged reaches farther, so it can fire on the opening round.
    assert.equal(ancientTurn.ranged.red, 0);
    assert.ok(industrialTurn.ranged.red > 0);

    const plate = techMods(army({ techs: ['plate'] }));
    assert.equal(plate.defense, 1.22);
    const trench = techMods(army({ era: 'industrial', techs: ['trench'] }));
    assert.equal(trench.defense, 1.25);
    assert.equal(trench.orgReg, 1.5);

    const wall = FORMATIONS.wall;
    const wedge = FORMATIONS.wedge;
    assert.ok(wall.defense > wedge.defense);
    assert.ok(wedge.melee > wall.melee);
});

test('siege holds the defender in place, raid starts with surprise', () => {
    const siege = new War(setup({ type: 'siege' }));
    siege.togglePlay();
    const siegeTurn = siege.advance(mulberry32(4));
    assert.ok(siegeTurn.notes.some(note => note.code === 'hold' && note.side === 'blue'));
    assert.ok(siege.distance > 0, 'defender holds so the gap stays open longer');

    const raid = new War(setup({ type: 'raid' }));
    assert.equal(raid.blue.morale, 55);
    assert.equal(raid.blue.organization, 55);
    raid.togglePlay();
    const raidTurn = raid.advance(mulberry32(4));
    assert.ok(raidTurn.notes.some(note => note.code === 'surprised' && note.side === 'blue'));
    assert.ok(raidTurn.ranged.red > 0, 'raiders strike before the lines close');
    assert.ok(raid.red.ammo < raid.red.maxAmmo, 'raiders carry lighter ammunition');
});

test('queued boosts raise power, spend, and recharge over three rounds', () => {
    const plain = new War(setup());
    const boosted = new War(setup());
    const randomA = mulberry32(9);
    const randomB = mulberry32(9);
    plain.togglePlay();
    boosted.togglePlay();
    plain.advance(randomA);
    boosted.advance(randomB);
    boosted.toggleBoost('red');
    const volleyA = plain.advance(randomA);
    const volleyB = boosted.advance(randomB);
    assert.ok(volleyB.ranged.red > volleyA.ranged.red);
    assert.equal(boosted.red.cooldown, 3);

    boosted.toggleBoost('red');
    assert.equal(boosted.red.queued, false, 'cooldown blocks a new queue');
    boosted.advance(mulberry32(9));
    boosted.advance(mulberry32(9));
    boosted.advance(mulberry32(9));
    assert.equal(boosted.red.cooldown, 0);
    boosted.toggleBoost('red');
    assert.equal(boosted.red.queued, true);
});

test('the survivor share is clamped while both armies remain', () => {
    assert.equal(new War(setup({ red: army({ count: 10 }), blue: army({ count: 200 }) })).redShare, 5);
    assert.equal(new War(setup({ red: army({ count: 1000 }), blue: army({ count: 5 }) })).redShare, 99);
    assert.equal(new War(setup({ red: army({ count: 5 }), blue: army({ count: 1000 }) })).redShare, 1);
});

test('random setups stay inside the supported ranges', () => {
    const sample = randomSetup(() => 0);
    assert.equal(sample.type, 'field');
    assert.equal(sample.field, 'valley');
    assert.equal(sample.red.era, 'ancient');
    assert.equal(sample.red.techs.length, 2);

    for (let i = 0; i < 200; i++) {
        const candidate = randomSetup();
        assert.ok(Object.hasOwn(BATTLE_TYPES, candidate.type));
        for (const side of ['red', 'blue']) {
            const army_ = candidate[side];
            assert.ok(ERAS.some(era => era.id === army_.era));
            assert.ok(Object.hasOwn(FORMATIONS, army_.formation));
            assert.ok(Object.hasOwn(COMMANDERS, army_.commander));
            assert.ok(army_.count >= 60 && army_.count <= 140 && army_.count % 5 === 0);
            assert.equal(army_.techs.length, 2);
            assert.ok(army_.techs.every(tech => TECH_IDS[army_.era].includes(tech)));
            assert.equal(new Set(army_.techs).size, 2);
        }
    }
});

test('random battles stay balanced and always finish', () => {
    let redWins = 0;
    let blueWins = 0;
    let draws = 0;
    for (let i = 0; i < 300; i++) {
        const war = new War(randomSetup(mulberry32(i * 7919 + 13)));
        run(war, i * 31 + 5);
        assert.equal(war.phase, 'finished');
        if (war.winner === 'red') redWins++;
        else if (war.winner === 'blue') blueWins++;
        else draws++;
    }
    assert.ok(redWins > 60, `red only won ${redWins}/300`);
    assert.ok(blueWins > 60, `blue only won ${blueWins}/300`);
    assert.ok(redWins + blueWins + draws === 300);
});
