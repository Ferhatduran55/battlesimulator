// Short synthesized arcade sounds. The context opens only on a user gesture.
let audio;

const notes = {
    start: [330, 494, 660],
    pause: [440, 330],
    boost: [660, 880],
    hit: [147],
    melee: [196, 116],
    volley: [392, 311],
    win: [392, 494, 587, 784],
    select: [523],
};

export function playSound(name, enabled = true) {
    if (!enabled || !window.AudioContext || !notes[name]) return;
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
