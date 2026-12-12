// Modal dialogs: army editor, battlefield picker, guide, settings.
import { useEffect, useRef } from 'react';
import { COMMANDERS, ERAS, FORMATIONS, TECH_IDS } from '../eras.js';
import { cap } from './gameCore.js';

function useDialog(open, onClose) {
    const ref = useRef(null);
    useEffect(() => {
        const dialog = ref.current;
        if (!dialog) return;
        if (open && !dialog.open) dialog.showModal();
        if (!open && dialog.open) dialog.close();
    }, [open]);
    useEffect(() => {
        const dialog = ref.current;
        if (!dialog) return undefined;
        const onClick = event => {
            if (event.target === dialog) onClose();
        };
        dialog.addEventListener('click', onClick);
        return () => dialog.removeEventListener('click', onClick);
    }, [onClose]);
    return ref;
}

function Dialog({ id, labelledBy, open, onClose, className = '', children }) {
    const ref = useDialog(open, onClose);
    return (
        <dialog id={id} aria-labelledby={labelledBy} className={className} ref={ref} onClose={onClose}>
            {children}
        </dialog>
    );
}

function CloseButton({ t, onClose }) {
    return (
        <button type="button" className="close" aria-label={t.close} title={t.close} onClick={onClose}>
            <svg aria-hidden="true"><use href="assets/icons.svg#close" /></svg>
        </button>
    );
}

function Choices({ name, entries, checked, onChange, multi = false }) {
    return (
        <div className="choice-grid">
            {entries.map(entry => (
                <label key={entry.id}>
                    <input
                        type={multi ? 'checkbox' : 'radio'}
                        name={name}
                        value={entry.id}
                        checked={checked(entry.id)}
                        onChange={() => onChange(entry.id)}
                    />
                    <span>
                        <b>{entry.label}</b>
                        {entry.desc ? <small>{entry.desc}</small> : null}
                    </span>
                </label>
            ))}
        </div>
    );
}

export function ArmyDialog({ t, open, side, draft, setDraft, onApply, onClose }) {
    const ref = useDialog(open, onClose);
    if (!side || !draft) return null;

    const eraEntries = ERAS.map(era => ({ id: era.id, label: t[`era${cap(era.id)}`] }));
    const commanderEntries = Object.keys(COMMANDERS).map(id => ({
        id, label: t[`commander${cap(id)}`], desc: t[`commander${cap(id)}Desc`],
    }));
    const formationEntries = Object.keys(FORMATIONS).map(id => ({
        id, label: t[`formation${cap(id)}`], desc: t[`formation${cap(id)}Desc`],
    }));
    const techEntries = TECH_IDS[draft.era].map(id => ({
        id, label: t[`tech${cap(id)}`], desc: t[`tech${cap(id)}Desc`],
    }));

    const toggleTech = id => {
        setDraft(current => {
            const has = current.techs.includes(id);
            let techs = has ? current.techs.filter(entry => entry !== id) : [...current.techs, id];
            if (techs.length > 2) techs = current.techs;
            return { ...current, techs };
        });
    };

    return (
        <dialog id="army" className={side} aria-labelledby="army-title" ref={ref} onClose={onClose}>
            <form
                className="dialog-content"
                id="army-form"
                onSubmit={event => {
                    event.preventDefault();
                    onApply(draft);
                }}
            >
                <header>
                    <h2 id="army-title">{t[side]}</h2>
                    <CloseButton t={t} onClose={onClose} />
                </header>
                <fieldset>
                    <legend>{t.era}</legend>
                    <div className="choice-grid eras">
                        {eraEntries.map(entry => (
                            <label key={entry.id}>
                                <input
                                    type="radio"
                                    name="era"
                                    value={entry.id}
                                    checked={draft.era === entry.id}
                                    onChange={() => setDraft(current => ({
                                        ...current,
                                        era: entry.id,
                                        techs: [],
                                    }))}
                                />
                                <span><b>{entry.label}</b></span>
                            </label>
                        ))}
                    </div>
                </fieldset>
                <fieldset>
                    <legend>{t.commander}</legend>
                    <Choices
                        name="commander"
                        entries={commanderEntries}
                        checked={id => draft.commander === id}
                        onChange={id => setDraft(current => ({ ...current, commander: id }))}
                    />
                </fieldset>
                <fieldset>
                    <legend>{t.formation}</legend>
                    <Choices
                        name="formation"
                        entries={formationEntries}
                        checked={id => draft.formation === id}
                        onChange={id => setDraft(current => ({ ...current, formation: id }))}
                    />
                </fieldset>
                <fieldset>
                    <legend>
                        {t.techs} <small className="tech-hint">{draft.techs.length}/2</small>
                    </legend>
                    <Choices
                        name="tech"
                        entries={techEntries}
                        multi
                        checked={id => draft.techs.includes(id)}
                        onChange={toggleTech}
                    />
                </fieldset>
                <label className="row" htmlFor="soldiers">
                    <span>{t.armySize}</span>
                    <output htmlFor="soldiers" id="army-size">{draft.count}</output>
                </label>
                <input
                    type="range"
                    min="100"
                    max="600"
                    step="20"
                    id="soldiers"
                    name="soldiers"
                    value={draft.count}
                    onChange={event => setDraft(current => ({ ...current, count: event.target.valueAsNumber }))}
                />
                <button className="action primary apply" type="submit">{t.apply}</button>
            </form>
        </dialog>
    );
}

const FIELD_BUILDINGS = {
    valley: 'castle',
    plain: 'town',
    mountain: 'castle',
    desert: 'town',
    hill: 'village',
    swamp: 'village',
};

export function FieldsDialog({ t, open, field, onChoose, onClose }) {
    const ref = useDialog(open, onClose);
    return (
        <dialog id="fields" aria-labelledby="fields-title" ref={ref} onClose={onClose}>
            <div className="dialog-content">
                <header>
                    <h2 id="fields-title">{t.fields}</h2>
                    <CloseButton t={t} onClose={onClose} />
                </header>
                <div className="fields-grid">
                    {Object.keys(FIELD_BUILDINGS).map(id => (
                        <button
                            key={id}
                            type="button"
                            aria-pressed={field === id}
                            onClick={() => onChoose(id)}
                        >
                            <img alt="" src={`assets/maps/${id}.webp`} />
                            <b>{t[id]}</b>
                            <span>{t[FIELD_BUILDINGS[id]]}</span>
                            <svg aria-hidden="true"><use href="assets/icons.svg#check" /></svg>
                        </button>
                    ))}
                </div>
            </div>
        </dialog>
    );
}

export function GuideDialog({ t, open, onClose }) {
    return (
        <Dialog id="guide" labelledBy="guide-title" open={open} onClose={onClose}>
            <div className="dialog-content">
                <header>
                    <h2 id="guide-title">{t.howTo}</h2>
                    <CloseButton t={t} onClose={onClose} />
                </header>
                <div className="instructions">
                    <img src="assets/mark.png" alt="" />
                    <div><h3>{t.setupTitle}</h3><p>{t.setupHelp}</p></div>
                    <img src="assets/sword.png" alt="" />
                    <div><h3>{t.boostTitle}</h3><p>{t.boostHelp}</p></div>
                    <img src="assets/shield.png" alt="" />
                    <div><h3>{t.winTitle}</h3><p>{t.winHelp}</p></div>
                </div>
                <div className="shortcuts">
                    <span><kbd>A</kbd> <kbd>←</kbd> <span>{t.attack}</span></span>
                    <span><kbd>D</kbd> <kbd>→</kbd> <span>{t.defend}</span></span>
                    <span><kbd>{t.space}</kbd> <span>{t.playPause}</span></span>
                    <span><kbd>R</kbd> <span>{t.reset}</span></span>
                </div>
            </div>
        </Dialog>
    );
}

export function SettingsDialog({ t, open, prefs, onChange, onClose }) {
    return (
        <Dialog id="settings" labelledBy="settings-title" open={open} onClose={onClose}>
            <div className="dialog-content">
                <header>
                    <h2 id="settings-title">{t.settings}</h2>
                    <CloseButton t={t} onClose={onClose} />
                </header>
                <label className="setting">
                    <span>{t.language}</span>
                    <select
                        id="language"
                        value={prefs.language}
                        onChange={event => onChange({ language: event.target.value })}
                    >
                        <option value="en" lang="en">English</option>
                        <option value="tr" lang="tr">Türkçe</option>
                    </select>
                </label>
                <label className="setting">
                    <span>{t.sound}</span>
                    <input
                        type="checkbox"
                        id="effects"
                        checked={prefs.sound}
                        onChange={event => onChange({ sound: event.target.checked })}
                    />
                </label>
                <label className="setting">
                    <span>{t.numbers}</span>
                    <input
                        type="checkbox"
                        id="numbers"
                        checked={prefs.numbers}
                        onChange={event => onChange({ numbers: event.target.checked })}
                    />
                </label>
                <label className="setting">
                    <span>{t.reduceMotion}</span>
                    <input
                        type="checkbox"
                        id="reduce-motion"
                        checked={!prefs.motion}
                        onChange={event => onChange({ motion: !event.target.checked })}
                    />
                </label>
            </div>
        </Dialog>
    );
}
