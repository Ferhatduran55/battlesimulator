import test from 'node:test';
import assert from 'node:assert/strict';
import { DETACHMENT_IDS, War, MAX_ROUNDS, DEPLOY, randomSetup } from '../war.js';

function mulberry32(seed) {
    return function () {
        seed |= 0;
        seed = seed + 0x6D2B79F5 | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

const army = (overrides = {}) => ({
    era: 'medieval',
    commander: 'bastion',
    formation: 'balanced',
    count: 300,
    techs: ['plate', 'longbow'],
    ...overrides,
});

const makeWar = (type = 'field', overrides = {}) => new War({
    type,
    field: 'valley',
    red: army({ commander: 'vanguard', ...overrides.red }),
    blue: army(overrides.blue),
});

function run(war, luck = 0.5, limit = MAX_ROUNDS) {
    const roll = typeof luck === 'function' ? luck : () => luck;
    war.togglePlay();
    let turns = 0;
    while (war.phase === 'running' && turns < limit) {
        war.advance(roll);
        turns++;
    }
    return war;
}

test('deploys an order of battle that sums to the army size', () => {
    const war = makeWar();
    for (const side of ['red', 'blue']) {
        const armySide = war[side];
        assert.equal(armySide.detachments.length, DETACHMENT_IDS.length);
        assert.equal(armySide.count, 300);
        const ids = armySide.detachments.map(det => det.id);
        assert.deepEqual(ids, DETACHMENT_IDS);
        for (const det of armySide.detachments) {
            assert.ok(det.count > 0, `${side}.${det.id} fields soldiers`);
            assert.equal(det.cohesion, 100);
        }
    }
    // The wings deploy wide, the vanguard leads, the reserve waits behind.
    const red = Object.fromEntries(war.red.detachments.map(det => [det.id, det]));
    assert.ok(Math.abs(red.left.z + DEPLOY.flankZ) < 1e-9);
    assert.ok(Math.abs(red.right.z - DEPLOY.flankZ) < 1e-9);
    assert.ok(red.vanguard.x > red.main.x, 'vanguard leads');
    assert.ok(red.reserve.x < red.main.x, 'reserve waits behind');
    // Mirror deployment across the field.
    const blue = Object.fromEntries(war.blue.detachments.map(det => [det.id, det]));
    assert.ok(Math.abs(red.main.x + blue.main.x) < 1e-9);
    assert.equal(red.left.z, blue.left.z, 'wings share the same field sides');
});

test('armies close, lock at contact, and never pass through each other', () => {
    const war = makeWar();
    war.togglePlay();
    let previous = war.distance;
    let shrank = false;
    for (let i = 0; i < 12; i++) {
        war.advance(() => 0.5);
        assert.ok(war.distance > 0, 'red stays west of blue');
        if (war.distance < previous) shrank = true;
        previous = war.distance;
    }
    assert.ok(shrank, 'the armies closed');
    assert.ok(previous < 45, 'lines met and locked');
    // The leading files hold at melee range rather than interpenetrating.
    const gap = Math.min(
        ...['left', 'center', 'right'].flatMap(sector => {
            const red = war.red.detachments.filter(det => !det.broken && det.count > 0 && (sector === 'center' ? det.role !== 'flank' && det.id !== 'reserve' || det.committed : det.id === sector));
            const blue = war.blue.detachments.filter(det => !det.broken && det.count > 0 && (sector === 'center' ? det.role !== 'flank' && det.id !== 'reserve' || det.committed : det.id === sector));
            if (!red.length || !blue.length) return [];
            return [Math.min(...blue.map(d => d.x)) - Math.max(...red.map(d => d.x))];
        }),
    );
    assert.ok(gap >= DEPLOY.meleeRange - 1e-6, `fronts locked at melee range (gap ${gap})`);
});

test('the battle opens with a march, then volleys and melee', () => {
    const war = makeWar();
    war.togglePlay();
    const turns = [];
    for (let i = 0; i < 40 && war.phase === 'running'; i++) turns.push(war.advance(() => 0.5));
    assert.equal(turns[0].phase, 'maneuver', 'the battle opens with a march');
    assert.ok(turns.some(turn => turn.ranged.red > 0 && turn.ranged.blue > 0), 'both sides volley');
    assert.ok(turns.some(turn => turn.contact), 'the lines collide');
    const firstContact = turns.findIndex(turn => turn.contact);
    assert.ok(turns.slice(0, firstContact).some(turn => turn.ranged.red + turn.ranged.blue > 0),
        'arrows fly before steel');
    assert.ok(turns.at(-1).phase === 'break' || war.phase === 'finished', 'battle resolves');
});

test('ammunition drains with every volley and then runs dry', () => {
    const war = makeWar();
    war.togglePlay();
    let dry = false;
    for (let i = 0; i < 30 && war.phase === 'running'; i++) {
        const turn = war.advance(() => 0.5);
        if (dry) assert.ok(!turn.notes.some(note => note.code === 'volley'), 'no volley after dry');
        if (turn.notes.some(note => note.code === 'ammoOut')) dry = true;
    }
    assert.ok(dry, 'ammo ran out');
    assert.equal(war.red.ammo, 0);
    assert.equal(war.blue.ammo, 0);
});

test('boosts queue, spend, and recharge over three rounds', () => {
    const war = makeWar();
    war.togglePlay();
    war.toggleBoost('red');
    assert.equal(war.red.queued, true);
    const turn = war.advance(() => 0.5);
    assert.ok(turn.notes.some(note => note.code === 'boostAttack'));
    assert.equal(war.red.cooldown, 3);
    assert.equal(war.red.queued, false);
    war.toggleBoost('red'); // cooling down: ignored
    assert.equal(war.red.queued, false);
    war.advance(() => 0.5);
    war.advance(() => 0.5);
    war.advance(() => 0.5);
    assert.equal(war.red.cooldown, 0);
    war.toggleBoost('red');
    assert.equal(war.red.queued, true);
});

test('the reserve commits when the main line bends', () => {
    const war = makeWar();
    war.togglePlay();
    war.advance(() => 0.5);
    war.red.main.cohesion = 40;
    const turn = war.advance(() => 0.5);
    const note = turn.notes.find(entry => entry.code === 'reserve');
    assert.ok(note, 'reserve order issued');
    assert.equal(note.side, 'red');
    assert.equal(war.red.reserve.committed, true);
    assert.equal(war.red.reserve.state, 'marching');
});

test('a wing that loses cohesion breaks and flees the field', () => {
    const war = makeWar();
    war.togglePlay();
    war.advance(() => 0.5);
    war.blue.left.cohesion = 1;
    war.blue.left.count = 10;
    const before = war.blue.count;
    const turn = war.advance(() => 0.5);
    const note = turn.notes.find(entry => entry.code === 'broke');
    assert.ok(note, 'wing reported broken');
    assert.equal(note.side, 'blue');
    assert.equal(note.det, 'left');
    assert.equal(war.blue.left.state, 'fleeing');
    assert.ok(turn.deserters.blue > 0, 'fleeing soldiers counted as deserters');
    assert.ok(war.blue.count < before);
});

test('an army whose morale collapses routs and ends the battle', () => {
    const war = makeWar();
    war.togglePlay();
    war.advance(() => 0.5);
    war.blue.morale = -20; // deep collapse: the rally bump cannot save it
    const turn = war.advance(() => 0.5);
    assert.ok(turn.notes.some(note => note.code === 'rout' && note.side === 'blue'));
    assert.equal(war.phase, 'finished');
    assert.equal(war.winner, 'red');
    assert.equal(turn.phase, 'break');
    for (const det of war.blue.detachments) assert.equal(det.state, 'fleeing');
});

test('the round limit falls back to a score decision', () => {
    const war = makeWar();
    war.togglePlay();
    for (let i = 0; i < MAX_ROUNDS + 2 && war.phase === 'running'; i++) {
        war.advance(() => 0); // no casualties: only the clock can decide
        for (const side of ['red', 'blue']) {
            war[side].morale = 80;
            war[side].organization = 80;
            war[side].health = 100;
        }
    }
    assert.equal(war.phase, 'finished');
    assert.equal(war.round, MAX_ROUNDS);
    assert.ok(['red', 'blue', 'draw'].includes(war.winner));
    const last = war.log.at(-1);
    assert.ok(last.notes.some(note => note.code === 'time'));
});

test('identical armies under constant luck stay symmetric', () => {
    const war = new War({
        type: 'field',
        field: 'plain',
        red: army(),
        blue: army(),
    });
    run(war, 0.5, 30);
    assert.ok(Math.abs(war.red.count - war.blue.count) <= 3,
        `symmetric fight stayed even (${war.red.count} vs ${war.blue.count})`);
});

test('raid: defenders are caught flat-footed and raiders strike first', () => {
    const war = makeWar('raid');
    war.togglePlay();
    const blueStart = war.blue.main.x;
    const field = makeWar('field');
    field.togglePlay();
    const turn = war.advance(() => 0.5);
    assert.ok(turn.notes.some(note => note.code === 'surprised'));
    assert.equal(war.blue.main.x, blueStart, 'defenders hold in round one');
    const fieldTurn = field.advance(() => 0.5);
    assert.ok(turn.distance < fieldTurn.distance, 'raiders close faster');
    assert.ok(turn.ranged.red > 0, 'surprise volley fires at any range');
    assert.ok(war.red.ammo < war.red.maxAmmo, 'raiders spend ammunition early');
});

test('siege: the defender never sallies and holds the stronger line', () => {
    const war = makeWar('siege');
    war.togglePlay();
    const blueStart = war.blue.main.x;
    for (let i = 0; i < 6; i++) war.advance(() => 0.5);
    assert.equal(war.blue.main.x, blueStart, 'defender holds position');
    assert.ok(war.log[0].notes.some(note => note.code === 'hold'));

    // Over a seeded sample of random setups the fortifications tip the balance.
    const rng = mulberry32(55);
    let red = 0;
    let blue = 0;
    for (let i = 0; i < 80; i++) {
        const setup = randomSetup(rng);
        setup.type = 'siege';
        const sample = new War(setup);
        run(sample, rng);
        if (sample.winner === 'red') red++;
        else if (sample.winner === 'blue') blue++;
    }
    assert.ok(blue > red, `defender won more often (${blue} vs ${red})`);
});

test('snapshot and setup packing round-trip through a restart', () => {
    const war = makeWar('raid');
    war.togglePlay();
    war.advance(() => 0.5);
    const snap = war.snapshot('red');
    assert.equal(snap.detachments.length, 5);
    assert.ok(snap.detachments.every(det => typeof det.cohesion === 'number'));
    const setup = war.activeSetup();
    const next = new War(setup);
    assert.equal(next.type, 'raid');
    assert.equal(next.red.count, war.red.maxCount);
    assert.deepEqual(next.pack('red'), setup.red);
});

test('random setups stay balanced across the sample', () => {
    const rng = mulberry32(777);
    let red = 0;
    let blue = 0;
    for (let i = 0; i < 150; i++) {
        const war = new War(randomSetup(rng));
        run(war, rng);
        if (war.winner === 'red') red++;
        else if (war.winner === 'blue') blue++;
    }
    assert.ok(red > 60 && blue > 50, `both sides win regularly (red ${red}, blue ${blue})`);
    assert.ok(Math.abs(red - blue) < 40, `no runaway bias (red ${red}, blue ${blue})`);
});
