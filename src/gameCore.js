// Shared game glue: defaults, preferences, log notes, small helpers.
import { text } from '../text.js';

export { text };
export const cap = word => word[0].toUpperCase() + word.slice(1);

export const DEFAULT_SETUP = {
    type: 'field',
    field: 'valley',
    red: { era: 'medieval', commander: 'vanguard', formation: 'balanced', count: 300, techs: ['plate', 'longbow'] },
    blue: { era: 'medieval', commander: 'bastion', formation: 'balanced', count: 300, techs: ['plate', 'longbow'] },
};

// Most important note wins the log cell; volleys read before the melee clash.
export const NOTE_ORDER = [
    'rout', 'time', 'broke', 'deserter', 'ammoOut',
    'boostAttack', 'boostDefend', 'initiative', 'hold', 'surprised',
    'flank', 'reserve', 'volley', 'melee',
];

export const DEPLOYMENT_LABELS = {
    vanguard: 'detVanguard',
    left: 'detLeft',
    main: 'detMain',
    right: 'detRight',
    reserve: 'detReserve',
};

export function noteText(turn, t) {
    for (const code of NOTE_ORDER) {
        const note = turn.notes.find(entry => entry.code === code);
        if (!note) continue;
        const fn = t[`note${cap(code)}`];
        if (typeof fn !== 'function') return fn;
        if (code === 'broke') {
            return fn(t[note.side] ?? '', t[`det${cap(note.det)}`] ?? '');
        }
        return fn(t[note.side] ?? '');
    }
    return '—';
}

export function loadPrefs() {
    const prefs = {
        language: navigator.language.startsWith('tr') ? 'tr' : 'en',
        sound: true,
        motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
        numbers: true,
        speed: 1,
    };
    try {
        const saved = JSON.parse(localStorage.getItem('battle-preferences'));
        if (saved) {
            if (Object.hasOwn(text, saved.language)) prefs.language = saved.language;
            if ([1, 2, 4].includes(saved.speed)) prefs.speed = saved.speed;
            for (const key of ['sound', 'motion', 'numbers']) {
                if (typeof saved[key] === 'boolean') prefs[key] = saved[key];
            }
        }
    } catch { /* The game also works with local storage blocked. */ }
    return prefs;
}

export function savePrefs(prefs) {
    try {
        localStorage.setItem('battle-preferences', JSON.stringify(prefs));
    } catch { /* Preferences still apply for this session. */ }
}
