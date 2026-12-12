import { BATTLE_TYPES, COMMANDERS, ERAS, FORMATIONS, TECH_IDS, randomSetup } from './eras.js';
import { War } from './war.js';
import { Battlefield } from './scene.js';
import { text } from './text.js';

const $ = selector => document.querySelector(selector);
const all = selector => document.querySelectorAll(selector);
const cap = word => word[0].toUpperCase() + word.slice(1);
const scene = new Battlefield($('#armies'));
const dialogs = [...all('dialog')];

const DEFAULT_SETUP = {
    type: 'field',
    field: 'valley',
    red: { era: 'medieval', commander: 'vanguard', formation: 'balanced', count: 100, techs: ['plate', 'longbow'] },
    blue: { era: 'medieval', commander: 'bastion', formation: 'balanced', count: 100, techs: ['plate', 'longbow'] },
};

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
let setup = structuredClone(DEFAULT_SETUP);
let war = new War(setup);
const clock = { time: 0, progress: 0, lastHit: -Infinity };

// Short synthesized arcade sounds. The context opens only on a user gesture.
let audio;
const notes = {
    start: [330, 494, 660], pause: [440, 330], boost: [660, 880],
    hit: [147], melee: [196, 116], volley: [392, 311], win: [392, 494, 587, 784], select: [523],
};
function playSound(name) {
    if (!preferences.sound || !window.AudioContext) return;
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume();
    const falling = name === 'hit' || name === 'melee';
    notes[name].forEach((pitch, i) => {
        const start = audio.currentTime + i * .09;
        const wave = audio.createOscillator();
        const gain = audio.createGain();
        wave.type = falling ? 'triangle' : name === 'volley' ? 'sawtooth' : 'square';
        wave.frequency.setValueAtTime(pitch, start);
        if (falling) wave.frequency.exponentialRampToValueAtTime(60, start + .08);
        gain.gain.setValueAtTime(falling ? .06 : .032, start);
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
    // Team buttons expose their visible stats as the accessible name, so an
    // aria-label here would hide that content from assistive tech.
    if (!button.classList.contains('team')) button.setAttribute('aria-label', title);
}

function localize() {
    document.documentElement.lang = preferences.language;
    t = text[preferences.language];
    for (const node of all('[data-text]')) node.textContent = t[node.dataset.text];
    for (const node of all('[data-label]')) label(node, t[node.dataset.label]);
    $('#log-toggle').setAttribute('aria-label', t.log);
    $('#language').value = preferences.language;
    $('#log tbody').replaceChildren();
    war.log.forEach(addLogEntry);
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
    const army = war[side];
    const team = $(`#${side}-army`);
    team.disabled = locked;
    team.querySelector('.count').textContent = army.count;
    team.querySelector('.era-tag').textContent = t[`era${cap(army.era)}`];
    team.querySelector('.cmd-tag').textContent = t[`commander${cap(army.commander)}`];
    const title = locked ? t[side] : t[team.dataset.label];
    label(team, `${title}: ${army.count} · ${t[`era${cap(army.era)}`]} · ${t[`commander${cap(army.commander)}`]}`);

    for (const vit of team.querySelectorAll('.vit')) {
        const stat = vit.dataset.stat;
        const value = stat === 'ammo' ? army.ammo : army[stat];
        const max = stat === 'ammo' ? army.maxAmmo : 100;
        const pct = Math.max(0, Math.min(100, Math.round(100 * value / max)));
        vit.querySelector('s').style.width = `${pct}%`;
        vit.querySelector('b').textContent = Math.round(value);
        vit.classList.toggle('low', pct <= 25);
        vit.classList.toggle('crit', pct <= 10);
    }

    const boost = $(`#${side}-boost`);
    const key = side === 'red' ? 'A' : 'D';
    boost.disabled = war.phase === 'finished' || army.cooldown > 0;
    boost.classList.toggle('recharging', army.cooldown > 0);
    boost.style.setProperty('--charge', `${98 * (1 - army.cooldown / 4)}%`);
    boost.setAttribute('aria-pressed', army.queued);
    boost.querySelector('kbd').textContent = army.queued ? '✓' : army.cooldown || key;
    boost.title = army.queued ? t.queued : army.cooldown ? t.recharge(army.cooldown) : t.boost;
}

function render() {
    const { phase, winner, redShare } = war;
    const locked = phase === 'running' || phase === 'paused';
    for (const side of ['red', 'blue']) renderTeam(side, locked);
    $('#shuffle').disabled = locked;
    $('#field').disabled = locked;
    $('#field-name').textContent = t[setup.field];
    $('#field').title = t[setup.field];
    const file = `assets/maps/${setup.field}.webp`;
    if ($('#landscape').getAttribute('src') !== file) $('#landscape').src = file;

    for (const button of all('[data-type]')) {
        const active = button.dataset.type === setup.type;
        button.setAttribute('aria-pressed', active);
        button.disabled = locked && !active;
        button.title = t[`type${cap(button.dataset.type)}`];
    }

    $('.balance').style.setProperty('--share', `${redShare}%`);
    $('.balance').setAttribute('aria-valuenow', redShare);
    $('.balance').setAttribute('aria-valuetext', `${t.red} ${redShare}%, ${t.blue} ${100 - redShare}%`);
    $('#red-share').textContent = `${redShare}%`;
    $('#blue-share').textContent = `${100 - redShare}%`;
    $('#round').textContent = String(war.round).padStart(2, '0');
    $('#play span').textContent = t[phase];
    icon($('#play'), phase === 'running' ? 'pause' : winner ? 'reset' : 'play');
    $('#play').title = `${t[phase]} (${t.space})`;

    const result = winner ? (winner === 'draw' ? t.draw : t[`${winner}Win`]) : '';
    $('.ribbon').hidden = !winner && phase !== 'paused';
    $('.ribbon').className = `ribbon ${winner || ''}`;
    $('#result').textContent = phase === 'paused' ? t.pausedTitle : result;
    $('#summary').textContent = winner ? `${t.round} ${war.round} · ${t.remaining(war.red.count + war.blue.count)}` : '';
    document.title = result ? `${result} · Battle Simulator` : 'Battle Simulator';
    $('#log .empty').hidden = war.round > 0;
    $('.log-scroll').hidden = war.round === 0;
    scene.dirty = true;
}

const NOTE_ORDER = ['rout', 'time', 'deserter', 'ammoOut', 'boostAttack', 'boostDefend', 'initiative', 'hold', 'surprised', 'melee', 'volley'];
function noteText(turn) {
    for (const code of NOTE_ORDER) {
        const note = turn.notes.find(entry => entry.code === code);
        if (!note) continue;
        const fn = t[`note${cap(code)}`];
        return typeof fn === 'function' ? fn(t[note.side] ?? '') : fn;
    }
    return '—';
}

function addLogEntry(turn) {
    const row = document.createElement('tr');
    row.insertCell().textContent = String(turn.round).padStart(2, '0');
    row.insertCell().textContent = t[`phase${cap(turn.phase)}`];
    const losses = row.insertCell();
    const parts = [];
    if (turn.casualties.red || turn.deserters.red) parts.push(`${t.red} −${turn.casualties.red + turn.deserters.red}`);
    if (turn.casualties.blue || turn.deserters.blue) parts.push(`${t.blue} −${turn.casualties.blue + turn.deserters.blue}`);
    losses.textContent = parts.join(' · ') || '—';
    if (parts.length) losses.classList.add('loss');
    row.insertCell().textContent = noteText(turn);
    $('#log tbody').prepend(row);
}

function loadScene() {
    scene.configure(war);
    scene.load(war, `assets/maps/${setup.field}.webp`);
}

function reset(nextSetup = setup) {
    setup = nextSetup;
    war = new War(setup);
    clock.progress = 0;
    clock.lastHit = -Infinity;
    $('#log tbody').replaceChildren();
    loadScene();
    render();
}

function togglePlay() {
    if (war.phase === 'finished') reset();
    war.togglePlay();
    playSound(war.phase === 'running' ? 'start' : 'pause');
    render();
}

function toggleExpanded() {
    const expanded = document.body.classList.toggle('expanded');
    $('#expand').setAttribute('aria-pressed', expanded);
    label($('#expand'), expanded ? t.shrink : t.expand);
    icon($('#expand'), expanded ? 'shrink' : 'expand');
    window.scrollTo(0, 0);
}

// One simulation clock, regardless of restarts or speed changes.
let previous = 0;
let painted = 0;
function frame(now) {
    const delta = Math.min((now - previous) / 1000, .15);
    previous = now;
    const frozen = war.phase === 'paused' || dialogs.some(dialog => dialog.open);
    if (!frozen && !document.hidden) {
        clock.time += delta;
        if (war.phase === 'running') {
            clock.progress += delta * preferences.speed;
            if (clock.progress >= 1) {
                clock.progress -= 1;
                clock.lastHit = clock.time;
                const turn = war.advance();
                scene.notify(turn, war);
                addLogEntry(turn);
                render();
                playSound(turn.phase === 'break' ? 'win'
                    : turn.phase === 'melee' ? 'melee'
                    : turn.phase === 'volley' ? 'volley' : 'hit');
            }
        }
    }
    const animating = !frozen && (preferences.motion || clock.time - clock.lastHit < 1);
    const interval = war.phase === 'running' ? 1000 / 40 : 1000 / 18;
    if (scene.dirty || (animating && now - painted >= interval)) {
        scene.draw(war, clock, preferences);
        painted = now;
    }
    requestAnimationFrame(frame);
}

// ---- army editor ----------------------------------------------------------

const armyForm = $('#army-form');
let editingSide;

function choiceList(container, name, entries, selected, { multi = false } = {}) {
    container.replaceChildren();
    for (const entry of entries) {
        const labelEl = document.createElement('label');
        const input = document.createElement('input');
        input.type = multi ? 'checkbox' : 'radio';
        input.name = name;
        input.value = entry.id;
        if (multi ? selected.includes(entry.id) : selected === entry.id) input.checked = true;
        const body = document.createElement('span');
        const title = document.createElement('b');
        title.textContent = entry.label;
        body.append(title);
        if (entry.desc) {
            const hint = document.createElement('small');
            hint.textContent = entry.desc;
            body.append(hint);
        }
        labelEl.append(input, body);
        container.append(labelEl);
    }
}

function eraEntries() {
    return ERAS.map(era => ({ id: era.id, label: t[`era${cap(era.id)}`] }));
}
function commanderEntries() {
    return Object.keys(COMMANDERS).map(id => ({
        id, label: t[`commander${cap(id)}`], desc: t[`commander${cap(id)}Desc`],
    }));
}
function formationEntries() {
    return Object.keys(FORMATIONS).map(id => ({
        id, label: t[`formation${cap(id)}`], desc: t[`formation${cap(id)}Desc`],
    }));
}
function techEntries(eraId) {
    return TECH_IDS[eraId].map(id => ({
        id, label: t[`tech${cap(id)}`], desc: t[`tech${cap(id)}Desc`],
    }));
}

function syncTechHint() {
    const checked = armyForm.querySelectorAll('[name="tech"]:checked').length;
    $('#army .tech-hint').textContent = `${checked}/2`;
}

function buildTechChoices(eraId, selected) {
    choiceList($('#tech-choice'), 'tech', techEntries(eraId), selected, { multi: true });
    for (const input of armyForm.querySelectorAll('[name="tech"]')) {
        input.onchange = () => {
            const checked = [...armyForm.querySelectorAll('[name="tech"]:checked')];
            if (checked.length > 2) input.checked = false;
            syncTechHint();
        };
    }
    syncTechHint();
}

function openArmy(side) {
    editingSide = side;
    const draft = setup[side];
    $('#army').className = side;
    $('#army-title').textContent = t[side];
    choiceList($('#era-choice'), 'era', eraEntries(), draft.era);
    choiceList($('#commander-choice'), 'commander', commanderEntries(), draft.commander);
    choiceList($('#formation-choice'), 'formation', formationEntries(), draft.formation);
    buildTechChoices(draft.era, draft.techs);
    for (const input of armyForm.querySelectorAll('[name="era"]')) {
        input.onchange = () => buildTechChoices(input.value, []);
    }
    $('#soldiers').value = draft.count;
    $('#army-size').value = draft.count;
    $('#army').showModal();
}

$('#soldiers').oninput = event => { $('#army-size').value = event.target.value; };

armyForm.onsubmit = event => {
    event.preventDefault();
    const era = armyForm.elements.era.value;
    const techs = [...armyForm.querySelectorAll('[name="tech"]:checked')].map(input => input.value);
    while (techs.length < 2) {
        const spare = TECH_IDS[era].find(id => !techs.includes(id));
        if (!spare) break;
        techs.push(spare);
    }
    const draft = {
        era,
        commander: armyForm.elements.commander.value,
        formation: armyForm.elements.formation.value,
        count: $('#soldiers').valueAsNumber,
        techs: techs.slice(0, 2),
    };
    reset({ ...setup, [editingSide]: draft });
    $('#army').close();
};

// ---- battlefield & type pickers -------------------------------------------

function buildFieldPicker() {
    const grid = $('.fields-grid');
    grid.replaceChildren();
    for (const [field, building] of Object.entries({ valley: 'castle', plain: 'town', mountain: 'castle', desert: 'town', hill: 'village', swamp: 'village' })) {
        const option = $('#field-option').content.firstElementChild.cloneNode(true);
        option.setAttribute('aria-pressed', field === setup.field);
        option.querySelector('img').src = `assets/maps/${field}.webp`;
        option.querySelector('b').textContent = t[field];
        option.querySelector('span').textContent = t[building];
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

for (const side of ['red', 'blue']) {
    $(`#${side}-army`).onclick = () => openArmy(side);
    $(`#${side}-boost`).onclick = () => {
        war.toggleBoost(side);
        playSound(war[side].queued ? 'boost' : 'select');
        render();
    };
}

$('#play').onclick = togglePlay;
$('#reset').onclick = () => {
    reset(war.phase === 'ready' ? structuredClone(DEFAULT_SETUP) : setup);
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
for (const button of all('[data-type]')) {
    button.onclick = () => {
        if ((war.phase === 'running' || war.phase === 'paused') && button.dataset.type !== setup.type) return;
        if (button.dataset.type !== setup.type) {
            reset({ ...setup, type: button.dataset.type });
            playSound('select');
        }
    };
}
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
    if (document.hidden && war.phase === 'running') {
        war.togglePlay();
        render();
    }
});

localize();
applyPreferences();
loadScene();
requestAnimationFrame(frame);
