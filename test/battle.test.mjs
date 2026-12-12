import assert from 'node:assert/strict';
import test from 'node:test';

import {
    Battle,
    COOLDOWN,
    DEFAULT_SETUP,
    FIELDS,
    SPECIALISTS,
    TIERS,
    UNITS,
    randomSetup,
} from '../battle.js';

const setup = (red = {}, blue = {}, field = 'valley') => ({
    field,
    red: { count: 100, unit: 'knight', tier: 3, ...red },
    blue: { count: 100, unit: 'knight', tier: 3, ...blue },
});

const cycle = values => {
    let index = 0;
    return () => values[index++ % values.length];
};

test('a new battle is ready, balanced and does not advance while paused', () => {
    const battle = new Battle(DEFAULT_SETUP);

    assert.equal(battle.phase, 'ready');
    assert.equal(battle.round, 0);
    assert.equal(battle.winner, null);
    assert.equal(battle.redShare, 50);
    assert.equal(battle.advance(() => 0.5), undefined);
    assert.equal(battle.round, 0);

    battle.togglePlay();
    assert.equal(battle.phase, 'running');
    battle.togglePlay();
    assert.equal(battle.phase, 'paused');
    assert.equal(battle.advance(() => 0.5), undefined);
});

test('deterministic rolls produce the same numeric result without any viewport input', () => {
    const first = new Battle(setup({ count: 10 }, { count: 10 }));
    const second = new Battle(setup({ count: 10 }, { count: 10 }));
    const random = cycle([0.9, 0.1]);

    first.togglePlay();
    second.togglePlay();
    const firstTurn = first.advance(random);
    const secondTurn = second.advance(random);

    assert.deepEqual(firstTurn, secondTurn);
    assert.equal(first.red.count, 10);
    assert.equal(first.blue.count, 3);
    assert.equal(firstTurn.blue.lost, 7);
});

test('a stronger roll wins the battle and terminates it', () => {
    const battle = new Battle(setup({ count: 10 }, { count: 10 }));
    const random = cycle([0.9, 0.1]);

    battle.togglePlay();
    battle.advance(random);
    const finalTurn = battle.advance(random);

    assert.equal(battle.winner, 'red');
    assert.equal(battle.phase, 'finished');
    assert.equal(battle.red.count, 10);
    assert.equal(battle.blue.count, 0);
    assert.equal(finalTurn.blue.lost, 3);
    assert.equal(battle.redShare, 100);

    battle.togglePlay();
    assert.equal(battle.phase, 'finished');
    assert.equal(battle.advance(random), undefined);
});

test('equal rolls damage both armies and can end in a draw', () => {
    const battle = new Battle(setup({ count: 3 }, { count: 3 }));

    battle.togglePlay();
    const turn = battle.advance(() => 0.5);

    assert.equal(turn.red.power, turn.blue.power);
    assert.equal(turn.red.lost, 3);
    assert.equal(turn.blue.lost, 3);
    assert.equal(battle.red.count, 0);
    assert.equal(battle.blue.count, 0);
    assert.equal(battle.winner, 'draw');
    assert.equal(battle.redShare, 50);
});

test('a queued boost increases power and then starts its cooldown', () => {
    const battle = new Battle(setup());

    battle.toggleBoost('red');
    assert.equal(battle.red.queued, true);
    battle.togglePlay();
    const boosted = battle.advance(() => 0.5);

    assert.equal(boosted.red.boosted, true);
    assert.ok(boosted.red.power > boosted.blue.power);
    assert.equal(battle.red.queued, false);
    assert.equal(battle.red.cooldown, COOLDOWN);

    battle.toggleBoost('red');
    assert.equal(battle.red.queued, false);

    battle.advance(() => 0.5);
    battle.advance(() => 0.5);
    battle.advance(() => 0.5);
    assert.equal(battle.red.cooldown, 0);

    battle.toggleBoost('red');
    assert.equal(battle.red.queued, true);
});

test('unit, tier and terrain advantages affect the roll', () => {
    const power = (red, blue, field = 'valley') => {
        const battle = new Battle(setup(red, blue, field));
        battle.togglePlay();
        return battle.advance(() => 0.5).red.power;
    };

    assert.ok(power({ unit: 'knight' }, { unit: 'guard' }) > power({ unit: 'guard' }, { unit: 'guard' }));
    assert.ok(power({ unit: 'paladin' }, { unit: 'knight' }, 'plain') > power({ unit: 'knight' }, { unit: 'knight' }, 'plain'));
    assert.ok(power({ tier: 10 }, { tier: 1 }) > power({ tier: 1 }, { tier: 1 }));
    assert.equal(SPECIALISTS[FIELDS.valley], 'knight');
    assert.equal(SPECIALISTS[FIELDS.plain], 'paladin');
    assert.equal(SPECIALISTS[FIELDS.hill], 'guard');
});

test('the displayed share is clamped while both armies are alive', () => {
    assert.equal(new Battle(setup({ count: 1 }, { count: 1000 })).redShare, 1);
    assert.equal(new Battle(setup({ count: 1000 }, { count: 1 })).redShare, 99);
    assert.equal(new Battle(setup({ count: 25 }, { count: 75 })).redShare, 25);
});

test('a rematch restores the original setup without mutating it', () => {
    const original = setup({ count: 10 }, { count: 10 });
    const battle = new Battle(original);
    const random = cycle([0.9, 0.1]);

    battle.togglePlay();
    battle.advance(random);
    battle.advance(random);
    assert.equal(battle.winner, 'red');

    const rematch = new Battle(original);
    assert.equal(rematch.phase, 'ready');
    assert.equal(rematch.round, 0);
    assert.equal(rematch.winner, null);
    assert.equal(rematch.red.count, 10);
    assert.equal(rematch.blue.count, 10);
    assert.deepEqual(original, setup({ count: 10 }, { count: 10 }));
});

test('random setups stay inside the supported ranges', () => {
    assert.deepEqual(randomSetup(() => 0), {
        field: 'valley',
        red: { unit: 'guard', tier: 1, count: 60 },
        blue: { unit: 'guard', tier: 1, count: 60 },
    });
    assert.deepEqual(randomSetup(() => 0.999999), {
        field: 'swamp',
        red: { unit: 'paladin', tier: 10, count: 140 },
        blue: { unit: 'paladin', tier: 10, count: 140 },
    });

    for (let i = 0; i < 100; i++) {
        const candidate = randomSetup();
        assert.ok(Object.hasOwn(FIELDS, candidate.field));
        for (const side of ['red', 'blue']) {
            assert.ok(Object.hasOwn(UNITS, candidate[side].unit));
            assert.ok(candidate[side].tier >= 1 && candidate[side].tier <= TIERS.length);
            assert.ok(candidate[side].count >= 60 && candidate[side].count <= 140);
            assert.equal(candidate[side].count % 5, 0);
        }
    }
});
