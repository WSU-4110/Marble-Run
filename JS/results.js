import { requireLogin } from './auth.js';
const REQUIRE_LOGIN = true;

const START_DELAY_MS = 400;     // pause before the first stat appears
const STAGGER_MS = 350;         // gap between stats
const COUNT_UP_MS = 700;        // how long a number takes to count up

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// What to show on each row. count: true means the number counts up from 0.
const stats = [
    { id: 'place',      label: 'Placed in: ',          value: localStorage.getItem('resultsPlace') || '1',      suffix: '',  count: false },
    { id: 'score',      label: 'Score: ',              value: localStorage.getItem('raceScore') ?? '0',         suffix: '%', count: true },
    { id: 'correct',    label: 'Correct answers: ',    value: localStorage.getItem('correctAnswers') || '?',    suffix: '',  count: true },
    { id: 'wrong',      label: 'Wrong answers: ',      value: localStorage.getItem('wrongAnswers') || '?',      suffix: '',  count: true },
    { id: 'unanswered', label: 'Unanswered questions: ', value: localStorage.getItem('unansweredQuestions') ?? '0', suffix: '', count: true },
    { id: 'coins',      label: 'Coins earned: ',       value: localStorage.getItem('coinsEarned') || '0',       suffix: '',  count: true },
];

function countUp(element, target, duration) {
    const start = performance.now();

    function step(now) {
        const t = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - t, 3);          // ease-out: fast, then settles
        element.textContent = Math.round(target * eased);
        if (t < 1) requestAnimationFrame(step);
    }
    element.textContent = 0;
    requestAnimationFrame(step);
}
const isWinner = Number(localStorage.getItem('resultsPlace') || '1') === 1;

function celebrateWin() {
    const lead = document.getElementById('lead');
    lead.textContent = 'You won! 🏆';
    lead.classList.add('win-banner');

    const placeValue = document.querySelector('#place .value');
    placeValue.classList.add('winner');

    // Flash once the row has finished sliding in
    if (!reduceMotion) {
        setTimeout(() => placeValue.classList.add('flash'), 600);
    }
}

function revealStat(stat, index) {
    const row = document.getElementById(stat.id);
    const valueSpan = row.querySelector('.value');

    if (index % 2 === 1) row.classList.add('from-right');   // alternate sides
    row.classList.add('show');

    const target = Number(stat.value);
    if (stat.count && !reduceMotion && Number.isFinite(target)) {
        countUp(valueSpan, target, COUNT_UP_MS);
    }
    if (stat.id === 'place' && isWinner) celebrateWin();
}

// Fill in the final values first (so they are right even if animation is skipped)
for (const stat of stats) {
    document.querySelector(`#${stat.id} .value`).textContent = stat.value;
}

const homeButton = document.getElementById('home-btn');
const restartButton = document.getElementById('restart-btn');
const buttons = [homeButton, restartButton];

function revealButtons() {
    for (const button of buttons) {
        button.classList.remove('btn-pre');
        if (!reduceMotion) button.classList.add('rise');
    }
}

if (reduceMotion) {
    stats.forEach(revealStat);
} else {
    // Hide the buttons until the last stat has landed
    buttons.forEach((b) => b.classList.add('btn-pre'));

    stats.forEach((stat, i) => {
        setTimeout(() => revealStat(stat, i), START_DELAY_MS + i * STAGGER_MS);
    });

    const lastStatAt = START_DELAY_MS + (stats.length - 1) * STAGGER_MS;
    setTimeout(revealButtons, lastStatAt + COUNT_UP_MS);
}

// Let player restart race
restartButton.addEventListener('click', () => {
    window.location.href = 'racing-screen.html';
});

// ---- Player info ----
// This stays last: the animations above are already scheduled, so waiting on
// the login check doesn't hold them up.
const coinCount = document.getElementById('coin-count');

if (REQUIRE_LOGIN) {
    const profile = await requireLogin(); // sends logged-out visitors to the login page
    if (profile) {
        coinCount.textContent = profile.coins ?? 0;
    }
}