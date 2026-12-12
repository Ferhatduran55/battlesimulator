import { Battle, COOLDOWN, DEFAULT_SETUP, FIELDS, SIDES, SPECIALISTS, TIERS, UNITS, randomSetup } from './battle.js';
import { Battlefield } from './scene.js';
import { text } from './text.js';

const $ = selector => document.querySelector(selector);
const all = selector => document.querySelectorAll(selector);
const scene = new Battlefield($('#armies'));
const dialogs = [...all('dialog')];
const preferences = {
    language: navigator.language.startsWith('tr') ? 'tr' : 'en',
    sound: true,
    motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
    numbers: true,
    speed: 1,
};

try {
    const saved = JSON.parse(localStorage.getItem('battle-preferences'));
    if (saved) {
        if (Object.hasOwn(text, saved.language)) preferences.language = saved.language;
        if ([1, 2, 4].includes(saved.speed)) preferences.speed = saved.speed;
        for (const key of ['sound', 'motion', 'numbers']) {
            if (typeof saved[key] === 'boolean') preferences[key] = saved[key];
        }
    }
} catch { /* The game also works with local storage blocked. */ }

let t = text[preferences.language];
let setup = DEFAULT_SETUP;
let battle = new Battle(setup);
const clock = { time: 0, progress: 0, lastHit: -Infinity };

// Short synthesized arcade sounds. The context is opened only on a user gesture.
let audio;
const notes = {
    start: [330, 494, 660], pause: [440, 330], boost: [660, 880],
    hit: [147], win: [392, 494, 587, 784], select: [523],
};
function playSound(name) {
    if (!preferences.sound || !window.AudioContext) return;
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume();
    const hit = name === 'hit';
    notes[name].forEach((pitch, i) => {
        const start = audio.currentTime + i * .09;
        const wave = audio.createOscillator();
        const gain = audio.createGain();
        wave.type = hit ? 'triangle' : 'square';
        wave.frequency.setValueAtTime(pitch, start);
        if (hit) wave.frequency.exponentialRampToValueAtTime(60, start + .08);
        gain.gain.setValueAtTime(hit ? .06 : .032, start);
        gain.gain.exponentialRampToValueAtTime(.0001, start + .17);
        wave.connect(gain).connect(audio.destination);
        wave.start(start);
        wave.stop(start + .18);
    });
}

function icon(button, name) {
    button.querySelector('use').setAttribute('href', `assets/icons.svg#${name}`);
}

function label(button, title) {
    button.title = title;
    button.setAttribute('aria-label', title);
}

function localize() {
    document.documentElement.lang = preferences.language;
    t = text[preferences.language];
    for (const node of all('[data-text]')) node.textContent = t[node.dataset.text];
    for (const node of all('[data-label]')) label(node, t[node.dataset.label]);
    $('#log-toggle').setAttribute('aria-label', t.log);
    $('#language').value = preferences.language;
    $('#log tbody').replaceChildren();
    battle.log.forEach(addLogEntry);
    render();
}

function applyPreferences(changes = {}) {
    Object.assign(preferences, changes);
    if (changes.language) localize();
    document.body.classList.toggle('reduce-motion', !preferences.motion);
    $('#reduce-motion').checked = !preferences.motion;
    $('#numbers').checked = preferences.numbers;
    $('#effects').checked = preferences.sound;
    $('#sound').setAttribute('aria-pressed', preferences.sound);
    icon($('#sound'), preferences.sound ? 'volume' : 'mute');
    for (const option of all('[data-speed]')) {
        option.setAttribute('aria-pressed', Number(option.dataset.speed) === preferences.speed);
    }
    scene.dirty = true;
    try {
        localStorage.setItem('battle-preferences', JSON.stringify(preferences));
    } catch { /* Preferences still apply for this session. */ }
}

function renderTeam(side, locked) {
    const army = battle[side];
    const team = $(`#${side}-army`);
    const unit = army.count === 1 && t.single ? t.single[army.unit] : t[army.unit];
    team.disabled = locked;
    team.querySelector('.count').textContent = army.count;
    team.querySelector('.unit').textContent = unit;
    team.querySelector('.tier').textContent = TIERS[army.tier - 1];
    const title = locked ? t[side] : t[team.dataset.label];
    label(team, `${title}: ${army.count} ${unit}, ${t.tier} ${TIERS[army.tier - 1]}`);

    const boost = $(`#${side}-boost`);
    const key = side === 'red' ? 'A' : 'D';
    boost.disabled = battle.phase === 'finished' || army.cooldown > 0;
    boost.classList.toggle('recharging', army.cooldown > 0);
    boost.style.setProperty('--charge', `${98 * (1 - army.cooldown / (COOLDOWN + 1))}%`);
    boost.setAttribute('aria-pressed', army.queued);
    boost.querySelector('kbd').textContent = army.queued ? '✓' : army.cooldown || key;
    boost.title = army.queued ? t.queued : army.cooldown ? t.recharge(army.cooldown) : t.boost;
}

function render() {
    const { phase, winner, field, redShare } = battle;
    const locked = phase === 'running' || phase === 'paused';
    for (const side of SIDES) renderTeam(side, locked);
    $('#shuffle').disabled = locked;
    $('#field').disabled = locked;
    $('#field-name').textContent = t[field];
    const building = FIELDS[field];
    $('#field').title = `${t[building]} · ${t[SPECIALISTS[building]]} +15%`;
    const file = `assets/maps/${field}.webp`;
    if ($('#landscape').getAttribute('src') !== file) $('#landscape').src = file;

    $('.balance').style.setProperty('--share', `${redShare}%`);
    $('.balance').setAttribute('aria-valuenow', redShare);
    $('.balance').setAttribute('aria-valuetext', `${t.red} ${redShare}%, ${t.blue} ${100 - redShare}%`);
    $('#red-share').textContent = `${redShare}%`;
    $('#blue-share').textContent = `${100 - redShare}%`;
    $('#round').textContent = String(battle.round).padStart(2, '0');
    $('#play span').textContent = t[phase];
    icon($('#play'), phase === 'running' ? 'pause' : winner ? 'reset' : 'play');
    $('#play').title = `${t[phase]} (${t.space})`;

    const result = winner ? (winner === 'draw' ? t.draw : t[`${winner}Win`]) : '';
    $('.ribbon').hidden = !winner && phase !== 'paused';
    $('.ribbon').className = `ribbon ${winner || ''}`;
    $('#result').textContent = phase === 'paused' ? t.pausedTitle : result;
    $('#summary').textContent = winner ? `${t.round} ${battle.round} · ${t.remaining(battle.red.count + battle.blue.count)}` : '';
    document.title = result ? `${result} · Battle Simulator` : 'Battle Simulator';
    $('#log .empty').hidden = battle.round > 0;
    $('.log-scroll').hidden = battle.round === 0;
    scene.dirty = true;
}

function addLogEntry(turn) {
    const row = document.createElement('tr');
    row.insertCell().textContent = turn.round;
    for (const side of SIDES) {
        const cell = row.insertCell();
        if (turn[side].boosted) {
            const mark = new Image();
            mark.src = side === 'red' ? 'assets/sword.png' : 'assets/shield.png';
            mark.alt = side === 'red' ? t.attack : t.defend;
            cell.append(mark);
        }
        cell.append(String(turn[side].power));
    }
    const losses = row.insertCell();
    for (const side of SIDES) {
        if (!turn[side].lost) continue;
        const loss = document.createElement('span');
        loss.className = side;
        loss.textContent = `${t[side]} −${turn[side].lost}`;
        if (losses.childElementCount) losses.append(' · ');
        losses.append(loss);
    }
    $('#log tbody').prepend(row);
}

function reset(nextSetup = setup) {
    setup = nextSetup;
    battle = new Battle(setup);
    clock.progress = 0;
    clock.lastHit = -Infinity;
    $('#log tbody').replaceChildren();
    render();
}

function togglePlay() {
    if (battle.phase === 'finished') reset();
    battle.togglePlay();
    playSound(battle.phase === 'running' ? 'start' : 'pause');
    render();
}

function toggleExpanded() {
    const expanded = document.body.classList.toggle('expanded');
    $('#expand').setAttribute('aria-pressed', expanded);
    label($('#expand'), expanded ? t.shrink : t.expand);
    icon($('#expand'), expanded ? 'shrink' : 'expand');
    window.scrollTo(0, 0);
}

// One simulation clock, regardless of how often the player restarts or changes speed.
let previous = 0;
let painted = 0;
function frame(now) {
    const delta = Math.min((now - previous) / 1000, .15);
    previous = now;
    const frozen = battle.phase === 'paused' || dialogs.some(dialog => dialog.open);
    if (!frozen && !document.hidden) {
        clock.time += delta;
        if (battle.phase === 'running') {
            clock.progress += delta * preferences.speed;
            if (clock.progress >= 1) {
                clock.progress -= 1;
                clock.lastHit = clock.time;
                addLogEntry(battle.advance());
                render();
                playSound(battle.winner ? 'win' : 'hit');
            }
        }
    }
    const animating = !frozen && (preferences.motion || clock.time - clock.lastHit < 1);
    const interval = battle.phase === 'running' ? 1000 / 40 : 1000 / 18;
    if (scene.dirty || (animating && now - painted >= interval)) {
        scene.draw(battle, clock, preferences);
        painted = now;
    }
    requestAnimationFrame(frame);
}

// Stage changes in the editor until the player confirms them.
const armyForm = $('#army-form');
let editingSide;
let tier;
function displayTier() {
    $('#army-tier').value = TIERS[tier - 1];
    $('#tier-bonus').textContent = `(+${(tier - 1) * 5}%)`;
    $('#lower').disabled = tier === 1;
    $('#higher').disabled = tier === TIERS.length;
}

function openArmy(side) {
    editingSide = side;
    const army = setup[side];
    $('#army').className = side;
    $('#army-title').textContent = t[side];
    for (const input of armyForm.elements.unit) {
        input.checked = input.value === army.unit;
        const card = input.parentElement;
        card.querySelector('img').src = `assets/units/${input.value}-${side}.png`;
        card.querySelector('span').textContent = `×${UNITS[input.value].toFixed(1)}`;
    }
    $('#army-size').value = $('#soldiers').value = army.count;
    tier = army.tier;
    displayTier();
    $('#army').showModal();
}

$('#soldiers').oninput = event => { $('#army-size').value = event.target.value; };
$('#lower').onclick = () => { tier--; displayTier(); };
$('#higher').onclick = () => { tier++; displayTier(); };
armyForm.onsubmit = event => {
    event.preventDefault();
    const unit = armyForm.elements.unit.value;
    const count = $('#soldiers').valueAsNumber;
    reset({ ...setup, [editingSide]: { unit, count, tier } });
    $('#army').close();
};

function buildFieldPicker() {
    const grid = $('.fields-grid');
    grid.replaceChildren();
    for (const [field, building] of Object.entries(FIELDS)) {
        const option = $('#field-option').content.firstElementChild.cloneNode(true);
        option.setAttribute('aria-pressed', field === setup.field);
        option.querySelector('img').src = `assets/maps/${field}.webp`;
        option.querySelector('b').textContent = t[field];
        option.querySelector('span').textContent = `${t[building]} · ${t[SPECIALISTS[building]]} +15%`;
        option.onclick = () => {
            if (field !== setup.field) reset({ ...setup, field });
            $('#fields').close();
        };
        grid.append(option);
    }
}

for (const opener of all('[data-open]')) {
    opener.onclick = () => {
        if (opener.dataset.open === 'fields') buildFieldPicker();
        document.getElementById(opener.dataset.open).showModal();
    };
}
for (const dialog of dialogs) {
    dialog.querySelector('.close').onclick = () => dialog.close();
    dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
}

for (const side of SIDES) {
    $(`#${side}-army`).onclick = () => openArmy(side);
    $(`#${side}-boost`).onclick = () => {
        battle.toggleBoost(side);
        playSound(battle[side].queued ? 'boost' : 'select');
        render();
    };
}
$('#play').onclick = togglePlay;
$('#reset').onclick = () => {
    reset(battle.phase === 'ready' ? DEFAULT_SETUP : setup);
    playSound('select');
};
$('#shuffle').onclick = () => { reset(randomSetup()); playSound('select'); };
$('#expand').onclick = toggleExpanded;
$('#log-toggle').onclick = () => {
    const log = $('#log');
    log.hidden = !log.hidden;
    $('#log-toggle').setAttribute('aria-expanded', !log.hidden);
    if (!log.hidden) log.scrollIntoView({ block: 'nearest', behavior: preferences.motion ? 'smooth' : 'auto' });
};
for (const option of all('[data-speed]')) {
    option.onclick = () => applyPreferences({ speed: Number(option.dataset.speed) });
}
$('#language').onchange = event => applyPreferences({ language: event.target.value });
$('#reduce-motion').onchange = event => applyPreferences({ motion: !event.target.checked });
$('#numbers').onchange = event => applyPreferences({ numbers: event.target.checked });
function toggleSound() {
    applyPreferences({ sound: !preferences.sound });
    playSound('select');
}
$('#sound').onclick = $('#effects').onchange = toggleSound;

document.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || dialogs.some(dialog => dialog.open)) return;
    const key = event.key.toLowerCase();
    const commands = { a: '#red-boost', arrowleft: '#red-boost', d: '#blue-boost', arrowright: '#blue-boost', r: '#reset', ' ': '#play' };
    if (key === 'escape' && document.body.classList.contains('expanded')) toggleExpanded();
    if (!Object.hasOwn(commands, key)) return;
    event.preventDefault();
    if (!event.repeat) $(commands[key]).click();
});

document.addEventListener('visibilitychange', () => {
    if (document.hidden && battle.phase === 'running') {
        battle.togglePlay();
        render();
    }
});

localize();
applyPreferences();
requestAnimationFrame(frame);
