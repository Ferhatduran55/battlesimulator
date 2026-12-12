// Battle Simulator — React application shell.
import { useEffect, useReducer, useRef, useState } from 'react';
import { text } from '../text.js';
import { randomSetup, War } from '../war.js';
import { DEFAULT_SETUP, loadPrefs, savePrefs } from './gameCore.js';
import {
    BattleLog,
    CameraHint,
    Controls,
    Orbat,
    Ribbon,
    SceneTools,
    Scoreboard,
} from './panels.jsx';
import {
    ArmyDialog,
    FieldsDialog,
    GuideDialog,
    SettingsDialog,
} from './dialogs.jsx';
import Scene from './Scene.jsx';
import { playSound } from './sound.js';

export default function App() {
    const [prefs, setPrefs] = useState(loadPrefs);
    const prefsRef = useRef(prefs);
    prefsRef.current = prefs;
    const [setup, setSetup] = useState(DEFAULT_SETUP);
    const [version, setVersion] = useState(0);
    const warRef = useRef(new War(DEFAULT_SETUP));
    const [, force] = useReducer(count => count + 1, 0);
    const [expanded, setExpanded] = useState(false);
    const [logOpen, setLogOpen] = useState(false);
    const [armySide, setArmySide] = useState(null);
    const [draft, setDraft] = useState(null);
    const [fieldsOpen, setFieldsOpen] = useState(false);
    const [guideOpen, setGuideOpen] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const logRef = useRef(null);
    const t = text[prefs.language];
    const war = warRef.current;
    const locked = war.phase === 'running' || war.phase === 'paused';

    // ---- locale, motion class, document title ----------------------------
    useEffect(() => {
        document.documentElement.lang = prefs.language;
        document.body.classList.toggle('reduce-motion', !prefs.motion);
    }, [prefs.language, prefs.motion]);

    const title = war.winner
        ? `${war.winner === 'draw' ? t.draw : t[`${war.winner}Win`]} · ${t.title}`
        : t.title;
    useEffect(() => {
        document.title = title;
    }, [title]);

    useEffect(() => {
        document.body.classList.toggle('expanded', expanded);
        if (expanded) window.scrollTo(0, 0);
    }, [expanded]);

    const applyPrefs = changes => setPrefs(current => {
        const next = { ...current, ...changes };
        savePrefs(next);
        return next;
    });

    // ---- battle lifecycle -------------------------------------------------
    function reset(nextSetup = setup) {
        setSetup(nextSetup);
        warRef.current = new War(nextSetup);
        setVersion(value => value + 1);
        force();
    }

    function togglePlay() {
        if (warRef.current.phase === 'finished') reset(setup);
        // Re-read after the possible reset: Rematch must start the NEW war.
        const current = warRef.current;
        current.togglePlay();
        playSound(current.phase === 'running' ? 'start' : 'pause', prefsRef.current.sound);
        force();
    }

    function toggleBoost(side) {
        warRef.current.toggleBoost(side);
        const army = warRef.current[side];
        playSound(army.queued ? 'boost' : 'select', prefsRef.current.sound);
        force();
    }

    function doReset() {
        reset(warRef.current.phase === 'ready' ? structuredClone(DEFAULT_SETUP) : setup);
        playSound('select', prefsRef.current.sound);
    }

    function shuffle() {
        reset(randomSetup());
        playSound('select', prefsRef.current.sound);
    }

    function chooseType(type) {
        if ((warRef.current.phase === 'running' || warRef.current.phase === 'paused') || type === setup.type) return;
        reset({ ...setup, type });
        playSound('select', prefsRef.current.sound);
    }

    function chooseField(field) {
        if (field === setup.field) return;
        reset({ ...setup, field });
        playSound('select', prefsRef.current.sound);
    }

    function applyArmy(side, armySetup) {
        reset({ ...setup, [side]: armySetup });
        setArmySide(null);
        setDraft(null);
    }

    function openArmy(side) {
        if (locked) return;
        setArmySide(side);
        setDraft({ ...setup[side], techs: [...setup[side].techs] });
    }

    function closeArmy() {
        setArmySide(null);
        setDraft(null);
    }

    // ---- turn clock -------------------------------------------------------
    useEffect(() => {
        let prev = 0;
        let acc = 0;
        let raf = 0;
        const frame = now => {
            const dt = prev ? Math.min(.15, (now - prev) / 1000) : 0;
            prev = now;
            const current = warRef.current;
            const frozen = Boolean(document.querySelector('dialog[open]')) || document.hidden;
            if (!frozen && current.phase === 'running') {
                acc += dt * prefsRef.current.speed;
                while (acc >= 1) {
                    acc -= 1;
                    const turn = current.advance();
                    if (turn) {
                        const sound = turn.phase === 'break' ? 'win'
                            : turn.phase === 'melee' ? 'melee'
                                : turn.phase === 'volley' ? 'volley'
                                    : 'hit';
                        playSound(sound, prefsRef.current.sound);
                        force();
                    } else break;
                }
            }
            raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
        return () => cancelAnimationFrame(raf);
    }, []);

    // ---- pause when the tab hides -----------------------------------------
    useEffect(() => {
        const onVisibility = () => {
            if (document.hidden && warRef.current.phase === 'running') {
                warRef.current.togglePlay();
                force();
            }
        };
        document.addEventListener('visibilitychange', onVisibility);
        return () => document.removeEventListener('visibilitychange', onVisibility);
    }, []);

    // ---- keyboard ----------------------------------------------------------
    const actionsRef = useRef({});
    actionsRef.current = {
        play: togglePlay,
        red: () => toggleBoost('red'),
        blue: () => toggleBoost('blue'),
        reset: doReset,
        expand: () => setExpanded(value => !value),
    };
    useEffect(() => {
        const commands = {
            ' ': 'play',
            a: 'red',
            arrowleft: 'red',
            d: 'blue',
            arrowright: 'blue',
            r: 'reset',
        };
        const onKeyDown = event => {
            if (event.altKey || event.ctrlKey || event.metaKey) return;
            if (document.querySelector('dialog[open]')) return;
            const tag = event.target?.tagName;
            if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || event.target?.isContentEditable) return;
            const key = event.key.toLowerCase();
            if (key === 'escape' && document.body.classList.contains('expanded')) {
                event.preventDefault();
                actionsRef.current.expand();
                return;
            }
            if (!Object.hasOwn(commands, key)) return;
            event.preventDefault();
            if (!event.repeat) actionsRef.current[commands[key]]();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    function toggleLog() {
        setLogOpen(open => {
            const next = !open;
            if (next && prefsRef.current.motion) {
                requestAnimationFrame(() => logRef.current?.scrollIntoView({ block: 'nearest' }));
            }
            return next;
        });
    }

    function toggleSound() {
        const sound = !prefsRef.current.sound;
        applyPrefs({ sound });
        if (sound) playSound('select', true);
    }

    return (
        <>
            <div className="shell">
                <header className="masthead">
                    <h1 lang="en">
                        <img src="assets/mark.png" width="56" height="56" alt="" />
                        <span>Battle <b>Simulator</b></span>
                    </h1>
                    <nav className="utilities">
                        <button type="button" className="help" onClick={() => setGuideOpen(true)}>
                            <svg aria-hidden="true"><use href="assets/icons.svg#book" /></svg>
                            <span>{t.howTo}</span>
                        </button>
                        <button
                            type="button"
                            className="square"
                            id="sound"
                            aria-pressed={prefs.sound}
                            aria-label={t.sound}
                            title={t.sound}
                            onClick={toggleSound}
                        >
                            <svg aria-hidden="true"><use href={`assets/icons.svg#${prefs.sound ? 'volume' : 'mute'}`} /></svg>
                        </button>
                        <button
                            type="button"
                            className="square"
                            id="open-settings"
                            aria-label={t.settings}
                            title={t.settings}
                            onClick={() => setSettingsOpen(true)}
                        >
                            <svg aria-hidden="true"><use href="assets/icons.svg#settings" /></svg>
                        </button>
                    </nav>
                </header>

                <main className="game">
                    <Scoreboard t={t} war={war} locked={locked} onEdit={openArmy} />
                    <section className="scene">
                        <Scene warRef={warRef} version={version} field={setup.field} prefs={prefs} />
                        <SceneTools
                            t={t}
                            setup={setup}
                            war={war}
                            locked={locked}
                            onType={chooseType}
                            onFields={() => setFieldsOpen(true)}
                            onExpand={() => setExpanded(value => !value)}
                            expanded={expanded}
                        />
                        <Orbat t={t} war={war} />
                        <CameraHint t={t} />
                        <Ribbon t={t} war={war} />
                    </section>
                    <Controls
                        t={t}
                        war={war}
                        prefs={prefs}
                        onPlay={togglePlay}
                        onBoost={toggleBoost}
                        onReset={doReset}
                        onShuffle={shuffle}
                        onSpeed={value => applyPrefs({ speed: value })}
                        onLog={toggleLog}
                        logOpen={logOpen}
                    />
                    <BattleLog t={t} war={war} open={logOpen} logRef={logRef} />
                </main>
            </div>

            <ArmyDialog
                t={t}
                open={Boolean(armySide)}
                side={armySide}
                draft={draft}
                setDraft={setDraft}
                onApply={army => applyArmy(armySide, army)}
                onClose={closeArmy}
            />
            <FieldsDialog
                t={t}
                open={fieldsOpen}
                field={setup.field}
                onChoose={field => {
                    chooseField(field);
                    setFieldsOpen(false);
                }}
                onClose={() => setFieldsOpen(false)}
            />
            <GuideDialog t={t} open={guideOpen} onClose={() => setGuideOpen(false)} />
            <SettingsDialog
                t={t}
                open={settingsOpen}
                prefs={prefs}
                onChange={applyPrefs}
                onClose={() => setSettingsOpen(false)}
            />
        </>
    );
}
