import { getSettings } from './settings.js';
import { setMusicDuckFactor } from './music.js';

const correctSound = new Audio('audio/correct.mp3');
const incorrectSound = new Audio('audio/incorrect.mp3');

let activeSound = null;

function playAnswerSound(sound) {
    const settings = getSettings();

    if (activeSound) {
        activeSound.pause();
        activeSound.currentTime = 0;
    }

    activeSound = null;
    setMusicDuckFactor(1);

    if (settings.muted || settings.sfxVolume === 0) return;

    sound.volume = settings.sfxVolume / 100;
    sound.currentTime = 0;
    activeSound = sound;

    //lower the background music while the sound effect plays
    setMusicDuckFactor(0.25);

    sound.play().catch(() => {
        if (activeSound === sound) {
            activeSound = null;
            setMusicDuckFactor(1);
        }
    });
}

function finishSound(sound) {
    if (activeSound === sound) {
        activeSound = null;
        setMusicDuckFactor(1);
    }
}

correctSound.addEventListener('ended', () => finishSound(correctSound));
incorrectSound.addEventListener('ended', () => finishSound(incorrectSound));

document.addEventListener('question:answered', (event) => {
    playAnswerSound(event.detail.correct ? correctSound : incorrectSound);
});

// Countdown sound effects
let countdownAudioContext = null;

function playCountdownSound(step) {
    const settings = getSettings();

    if (settings.muted || settings.sfxVolume === 0) return;

    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;

    if (!countdownAudioContext) {
        countdownAudioContext = new AudioContext();
    }

    const context = countdownAudioContext;

    if (context.state === 'suspended') {
        context.resume().catch(() => {});
    }

    const volume = (settings.sfxVolume / 100) * 0.40;

    function playNote(frequency, delay, duration) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();

        const start = context.currentTime + delay;

        oscillator.type = 'triangle';
        oscillator.frequency.value = frequency;

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(
            volume, start + 0.02
        );
        gain.gain.exponentialRampToValueAtTime(
            0.001, start + duration
        );

        oscillator.connect(gain);
        gain.connect(context.destination);

        oscillator.start(start);
        oscillator.stop(start + duration);
    }

    switch (step) {
        case 'GET READY!':
            playNote(523.25, 0, 0.18);
            playNote(659.25, 0.15, 0.25);
            break;

        case '3':
            playNote(523.25, 0, 0.22);
            break;

        case '2':
            playNote(659.25, 0, 0.22);
            break;

        case '1':
            playNote(783.99, 0, 0.22);
            break;

        case 'GO!':
            playNote(783.99, 0, 0.18);
            playNote(1046.50, 0.10, 0.20);
            playNote(1318.51, 0.20, 0.30);
            break;
    }
}

document.addEventListener('race:countdown', (event) => {
    playCountdownSound(event.detail.step);
});