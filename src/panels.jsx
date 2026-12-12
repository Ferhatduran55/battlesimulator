// Presentational panels: scoreboard, scene tools, order of battle, controls, log.
import { DEPLOYMENT_LABELS, NOTE_ORDER, cap, noteText } from './gameCore.js';

const VITALS = [
    { stat: 'morale', key: 'vitalMorale' },
    { stat: 'ammo', key: 'vitalAmmo' },
    { stat: 'health', key: 'vitalHealth' },
    { stat: 'organization', key: 'vitalOrg' },
];

function Vital({ t, stat, labelKey, value, max }) {
    const pct = Math.max(0, Math.min(100, Math.round(100 * value / max)));
    const cls = pct <= 10 ? 'crit' : pct <= 25 ? 'low' : '';
    return (
        <span className={`vit ${cls}`} data-stat={stat}>
            <i>{t[labelKey]}</i>
            <u><s style={{ width: `${pct}%` }} /></u>
            <b>{Math.round(value)}</b>
        </span>
    );
}

function Team({ side, t, army, locked, onEdit }) {
    const title = `${locked ? t[side] : t[`edit${cap(side)}`]}: ${army.count} · ${t[`era${cap(army.era)}`]} · ${t[`commander${cap(army.commander)}`]}`;
    return (
        <button
            type="button"
            className={`team ${side}`}
            id={`${side}-army`}
            aria-haspopup="dialog"
            disabled={locked}
            title={title}
            onClick={onEdit}
        >
            <img
                src={side === 'red' ? 'assets/lion.png' : 'assets/eagle.png'}
                className="crest"
                alt=""
                width="79"
                height="96"
            />
            <span className="info">
                <span className="team-name">
                    <span>{t[side]}</span>
                    <span className="edit"><svg aria-hidden="true"><use href="assets/icons.svg#pencil" /></svg></span>
                </span>
                <span className="stats">
                    <span className="troops">
                        <svg aria-hidden="true"><use href="assets/icons.svg#troops" /></svg>
                        <b className="count">{army.count}</b>
                    </span>
                    <span className="era-tag">{t[`era${cap(army.era)}`]}</span>
                    <span className="cmd-tag">{t[`commander${cap(army.commander)}`]}</span>
                </span>
                <span className="vitals">
                    {VITALS.map(({ stat, key }) => (
                        <Vital
                            key={stat}
                            t={t}
                            stat={stat}
                            labelKey={key}
                            value={stat === 'ammo' ? army.ammo : army[stat]}
                            max={stat === 'ammo' ? army.maxAmmo : 100}
                        />
                    ))}
                </span>
            </span>
        </button>
    );
}

export function Scoreboard({ t, war, locked, onEdit }) {
    const redShare = war.redShare;
    const balanceText = `${t.red} ${redShare}%, ${t.blue} ${100 - redShare}%`;
    return (
        <section className="scoreboard">
            <div className="matchup">
                <Team side="red" t={t} army={war.red} locked={locked} onEdit={() => onEdit('red')} />
                <div className="versus" aria-hidden="true"><i></i><span>VS</span><i></i></div>
                <Team side="blue" t={t} army={war.blue} locked={locked} onEdit={() => onEdit('blue')} />
            </div>
            <div
                className="balance"
                role="meter"
                aria-valuemin="0"
                aria-valuemax="100"
                aria-valuenow={redShare}
                aria-valuetext={balanceText}
                aria-label={t.balance}
                style={{ '--share': `${redShare}%` }}
            >
                <span className="red" id="red-share">{redShare}%</span>
                <div className="track"><div className="red-fill" /><div className="jewel" /></div>
                <span className="blue" id="blue-share">{100 - redShare}%</span>
            </div>
        </section>
    );
}

export function SceneTools({ t, setup, war, locked, onType, onFields, onExpand, expanded }) {
    return (
        <div className="scene-tools">
            <div className="types segmented" role="group" aria-label={t.battleType}>
                {['field', 'siege', 'raid'].map(type => (
                    <button
                        key={type}
                        type="button"
                        data-type={type}
                        aria-pressed={setup.type === type}
                        disabled={locked && setup.type !== type}
                        title={t[`type${cap(type)}`]}
                        onClick={() => onType(type)}
                    >
                        {t[`short${cap(type)}`]}
                    </button>
                ))}
            </div>
            <button
                type="button"
                id="field"
                className="chip"
                aria-haspopup="dialog"
                disabled={locked}
                title={t[setup.field]}
                onClick={onFields}
            >
                <svg aria-hidden="true"><use href="assets/icons.svg#pin" /></svg>
                <span>{t[setup.field]}</span>
                <svg className="caret" aria-hidden="true"><use href="assets/icons.svg#down" /></svg>
            </button>
            <span className="chip round">
                <svg aria-hidden="true"><use href="assets/icons.svg#hourglass" /></svg>
                <span>{t.round}</span> <b id="round">{String(war.round).padStart(2, '0')}</b>
            </span>
            <button
                type="button"
                className="chip"
                id="expand"
                aria-pressed={expanded}
                title={expanded ? t.shrink : t.expand}
                aria-label={expanded ? t.shrink : t.expand}
                onClick={onExpand}
            >
                <svg aria-hidden="true"><use href={`assets/icons.svg#${expanded ? 'shrink' : 'expand'}`} /></svg>
            </button>
        </div>
    );
}

export function Orbat({ t, war }) {
    return (
        <>
            {['red', 'blue'].map(side => (
                <div key={side} className={`orbat ${side}`} aria-hidden="true">
                    {war[side].detachments.map(det => (
                        <span key={det.id} className={`ob ${det.count <= 0 ? 'gone' : ''}`}>
                            <i>{t[DEPLOYMENT_LABELS[det.id]]}</i>
                            <b>{det.count}</b>
                        </span>
                    ))}
                </div>
            ))}
        </>
    );
}

export function Ribbon({ t, war }) {
    const { winner } = war;
    const visible = Boolean(winner);
    const text = winner === 'draw' ? t.draw : winner ? t[`${winner}Win`] : '';
    const summary = winner ? `${t.round} ${war.round} · ${t.remaining(war.red.count + war.blue.count)}` : '';
    return (
        <div className="announcement" aria-live="polite" aria-atomic="true">
            <div className={`ribbon ${winner || ''}`} hidden={!visible}>
                <strong>{text}</strong>
                <span id="summary">{summary}</span>
            </div>
        </div>
    );
}

export function Controls({ t, war, prefs, onPlay, onBoost, onReset, onShuffle, onSpeed, onLog, logOpen }) {
    const { phase, winner } = war;
    return (
        <div className="controls">
            <div className="actions">
                {['red', 'blue'].map(side => {
                    const army = war[side];
                    const key = side === 'red' ? 'A' : 'D';
                    const cooling = army.cooldown > 0;
                    return (
                        <button
                            key={side}
                            type="button"
                            className={`action ${side}`}
                            id={`${side}-boost`}
                            aria-keyshortcuts={side === 'red' ? 'a ArrowLeft' : 'd ArrowRight'}
                            aria-pressed={army.queued}
                            disabled={phase === 'finished' || cooling}
                            title={army.queued ? t.queued : cooling ? t.recharge(army.cooldown) : t.boost}
                            style={{ '--charge': `${98 * (1 - army.cooldown / 4)}%` }}
                            onClick={() => onBoost(side)}
                        >
                            <img src={side === 'red' ? 'assets/sword.png' : 'assets/shield.png'} alt="" />
                            <span>{side === 'red' ? t.attack : t.defend}</span>
                            <kbd>{army.queued ? '✓' : cooling ? army.cooldown : key}</kbd>
                        </button>
                    );
                })}
                <button
                    type="button"
                    className="action primary"
                    id="play"
                    aria-keyshortcuts="Space"
                    title={`${t[phase]} (${t.space})`}
                    onClick={onPlay}
                >
                    <svg aria-hidden="true"><use href={`assets/icons.svg#${phase === 'running' ? 'pause' : winner ? 'reset' : 'play'}`} /></svg>
                    <span>{t[phase]}</span>
                </button>
            </div>
            <div className="toolbar">
                <div className="setup-tools">
                    <button type="button" id="shuffle" disabled={phase === 'running' || phase === 'paused'} onClick={onShuffle}>
                        <svg aria-hidden="true"><use href="assets/icons.svg#shuffle" /></svg>
                        <span>{t.randomize}</span>
                    </button>
                    <button type="button" id="reset" aria-keyshortcuts="r" onClick={onReset}>
                        <svg aria-hidden="true"><use href="assets/icons.svg#reset" /></svg>
                        <span>{t.reset}</span>
                    </button>
                </div>
                <div className="speed" role="group" aria-label={t.speed}>
                    <span>
                        <svg aria-hidden="true"><use href="assets/icons.svg#speed" /></svg>
                        <span>{t.speed}</span>
                    </span>
                    <div className="segmented">
                        {[1, 2, 4].map(value => (
                            <button
                                key={value}
                                type="button"
                                data-speed={value}
                                aria-pressed={prefs.speed === value}
                                onClick={() => onSpeed(value)}
                            >
                                {value}×
                            </button>
                        ))}
                    </div>
                </div>
                <button
                    type="button"
                    id="log-toggle"
                    aria-controls="log"
                    aria-expanded={logOpen}
                    aria-label={t.log}
                    onClick={onLog}
                >
                    <svg aria-hidden="true"><use href="assets/icons.svg#scroll" /></svg>
                    <span data-text="log">{t.log}</span>
                    <span data-text="shortLog">{t.shortLog}</span>
                    <svg className="caret" aria-hidden="true"><use href="assets/icons.svg#down" /></svg>
                </button>
            </div>
        </div>
    );
}

export function BattleLog({ t, war, open, logRef }) {
    const rows = [...war.log].reverse();
    return (
        <section id="log" hidden={!open} ref={logRef}>
            <p className="empty" hidden={war.round > 0}>{t.empty}</p>
            <div className="log-scroll" tabIndex={0} hidden={war.round === 0}>
                <table>
                    <thead>
                        <tr>
                            <th scope="col">{t.round}</th>
                            <th scope="col">{t.phaseHdr}</th>
                            <th scope="col">{t.losses}</th>
                            <th scope="col">{t.noteHdr}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map(turn => {
                            const parts = [];
                            if (turn.casualties.red || turn.deserters.red) parts.push(`${t.red} −${turn.casualties.red + turn.deserters.red}`);
                            if (turn.casualties.blue || turn.deserters.blue) parts.push(`${t.blue} −${turn.casualties.blue + turn.deserters.blue}`);
                            return (
                                <tr key={turn.round}>
                                    <td>{String(turn.round).padStart(2, '0')}</td>
                                    <td>{t[`phase${cap(turn.phase)}`]}</td>
                                    <td className={parts.length ? 'loss' : ''}>{parts.join(' · ') || '—'}</td>
                                    <td>{noteText(turn, t)}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </section>
    );
}

export function CameraHint({ t }) {
    return <span className="chip camera-hint" aria-hidden="true">{t.cameraHint}</span>;
}

export { NOTE_ORDER };
