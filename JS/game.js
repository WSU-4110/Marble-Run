import { requireLogin, isGuest } from './auth.js';
import { db } from './supabase.js';
import { generateQuestion, loadRecommendedQuestions } from './question.js';
import {
    initRace3D,
    setRaceState,
    resetRace3D,
    setBotStates,
    activateFlame,
    deactivateFlame,
    setFlameStrategy,
    ParticleFlameStrategy,
    SpriteFlameStrategy,
    ConeFlameStrategy,
    // Freeze (Strategy pattern)
    activateFreeze,
    deactivateFreeze,
    setFreezeStrategy,
    IceCrystalFreezeStrategy,
    FrostParticleFreezeStrategy,
    activateAmulet,
    activateConfetti,
} from './race3d.js';
import { QuestionTimer } from './questionTimer.js';
import { BotFactory } from './bot.js';
import { getEquippedImages } from './equipped.js';
import { startMusic, stopMusic } from './music.js';
import './sounds.js';

// ============================================================================
// TEST MODE: Set to true to bypass the database.
// ============================================================================
const TEST_MODE = false;

const REQUIRE_LOGIN = true;
// Seconds per question depend on the chosen difficulty
const QUESTION_SECONDS_BY_DIFFICULTY = { easy: 10, medium: 8, hard: 6 };
const QUESTION_SECONDS =
    QUESTION_SECONDS_BY_DIFFICULTY[localStorage.getItem('difficulty')] ?? 10;
const TRACK_METERS = 100;
const BASE_SPEED = 3;
const BOOST_SPEED = 5;
const SLOW_SPEED = 1;
const EFFECT_MS = 1000;
const FINISH_REDIRECT_DELAY_MS = 2500; // pause after the finish line before leaving

//speed boost
const FIRE_BOOST_SPEED = 5;
const FIRE_BOOST_DURATION = 2000;
const FIRE_BOOST_COOLDOWN = 2000; // starts when the boost starts

// Slowdown ability
const SLOWDOWN_DURATION = 2000;
const SLOWDOWN_COOLDOWN = 2000; // starts when the slowdown starts

const searchID = (id) => document.getElementById(id);

let current = null;   // the question on screen: { num1, symbol, num2, answer }

let distance = 0;
let effect = null;
let lastTime = null;
let racing = false;
let bots = [];

let difficultQuestions = [];  // questions loaded from the server for "recommended" difficulty

// Some stats that will be tracked
let correctAnswers = 0;
let wrongAnswers = 0;
let unansweredQuestions = 0;


let fireBoostUnlocked = false;
let fireBoostEndsAt = 0;
let fireBoostCooldownEndsAt = 0;
let speedBoostsOwned = 0;
let raceVersion = 0;

// Which flame strategy to use for the boost. Change this one line to switch effects:
//   new ConeFlameStrategy()      -> flickering cone + light
//   new SpriteFlameStrategy()    -> billboard sprite flame
//   new ParticleFlameStrategy()  -> sparks rising behind the marble
let flameStrategyFactory = () => new ParticleFlameStrategy();

// Which freeze strategy to use for the Slow Down effect on bots.
//   new IceCrystalFreezeStrategy()      -> ice cage with crystal spikes
//   new FrostParticleFreezeStrategy()   -> orbiting snowflakes + frost ring
let freezeStrategyFactory = () => new FrostParticleFreezeStrategy();

let slowdownsOwned = 0;
let slowdownCooldownEndsAt = 0;
let slowdownBusy = false;

// Amulet protection
let amuletsOwned = 0;
let amuletArmed = false;
let amuletBusy = false;

let totalTime = 0;
let endingPlace = 1;

let raceStartTime = 0;
let raceSavePromise = null;
let lastRaceResults = null;


function say(text, kind = '') {//usde to show feedback to the player, like "correct" or "wrong"
    const gameBox = document.querySelector('.game');
    searchID('feedback').textContent = text;
    gameBox.classList.remove('glow-ok', 'glow-error');
    void gameBox.offsetWidth;
    if (kind === 'ok') {
        gameBox.classList.add('glow-ok');
    } else if (kind === 'error') {
        gameBox.classList.add('glow-error');
    }
}

function announce(name, detail = {}) {
    document.dispatchEvent(new CustomEvent(name, { detail }));
}


function currentSpeed(now) {
    // Fire Boost takes priority over other speed effects
    if (now < fireBoostEndsAt) {
        return FIRE_BOOST_SPEED;
    }

    // Normal speed effects from answering questions
    return effect && now < effect.endsAt
        ? effect.speed
        : BASE_SPEED;
}


function applyEffect(speed) {
    effect = { speed, endsAt: performance.now() + EFFECT_MS };
}

async function applySlowdownOrUseAmulet() {
    if (!amuletArmed) {
        applyEffect(SLOW_SPEED);
        return;
    }

    if (amuletBusy) return;

    amuletBusy = true;
    amuletArmed = false;

    const amuletButton = searchID('amulet');
    amuletButton.disabled = true;
    amuletButton.classList.remove('ready');

    if (TEST_MODE) {
        amuletsOwned = 0;
    } else {
        const { data, error } = await db.rpc('use_amulet');

        if (error) {
            console.error('Could not use Amulet:', error.message);
            amuletBusy = false;
            amuletArmed = false;
            applyEffect(SLOW_SPEED);
            return;
        }

        amuletsOwned = data.amulets;
    }

    activateAmulet();

    amuletBusy = false;
    amuletButton.textContent = '🛡️';
    amuletButton.disabled = true;

    say('Amulet protected you from slowing down!', 'ok');
}

function render(speed) {
    // The HUD text (distance / speed) has been removed from the UI.
    // The 3D scene still needs the race state and bot states updated each frame.
    setRaceState(distance, speed);
    setBotStates(bots.map((b) => b.toState()));
}

function frame(now) {
    if (!racing) return;

    // Turn the flame off once the boost ends
    if (fireBoostEndsAt > 0 && now >= fireBoostEndsAt) {
        fireBoostEndsAt = 0;
        deactivateFlame();
    }

    if (fireBoostCooldownEndsAt > 0) {
        const fireButton = searchID('fire-boost');

        const remaining = Math.max(
            0,
            Math.ceil((fireBoostCooldownEndsAt - now) / 1000)
        );

        if (remaining > 0) {
            // Show seconds remaining
            fireButton.textContent = remaining;
        } else {
            // Cooldown finished
            fireBoostCooldownEndsAt = 0;
            fireButton.textContent = '🔥';

            // Only enable the button if boosts are available (or if in TEST_MODE)
            fireBoostUnlocked = TEST_MODE || speedBoostsOwned > 0;

            fireButton.disabled = !fireBoostUnlocked;
            fireButton.classList.toggle('ready', fireBoostUnlocked);
        }
    }

    // Slow Down cooldown
    if (slowdownCooldownEndsAt > 0) {
        const slowdownButton = searchID('slowdown');

        const remaining = Math.max(
            0,
            Math.ceil((slowdownCooldownEndsAt - now) / 1000)
        );

        if (remaining > 0) {
            slowdownButton.textContent = remaining;
        } else {
            slowdownCooldownEndsAt = 0;
            slowdownButton.textContent = '❄️';

            // Only enable if slowdowns are available (or if in TEST_MODE)
            const slowdownUnlocked = TEST_MODE || slowdownsOwned > 0;

            slowdownButton.disabled = !slowdownUnlocked || slowdownBusy;
            slowdownButton.classList.toggle('ready', !slowdownButton.disabled);
        }
    }

    if (lastTime === null) lastTime = now;
    const dt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;

    const speed = currentSpeed(now);
    distance = Math.min(distance + speed * dt, TRACK_METERS);

    for (const bot of bots) {
        bot.update(now, dt, TRACK_METERS);
    }

    render(speed);
    if (distance >= TRACK_METERS) { finishRace(); coastAfterFinish(speed); return; }
    requestAnimationFrame(frame);
}

// After crossing the line the marble keeps rolling and brakes to a stop
// instead of freezing on the finish line. Bots keep racing to the line and
// coast to a stop too (see BotMarble.coast). Purely visual: results are already saved.
const COAST_METERS = 20; // keep below EXTRA_TRACK in race3d.js (30) so the marble stays on the track

function coastAfterFinish(startSpeed) {
    const version = raceVersion;
    const decel = (startSpeed * startSpeed) / (2 * COAST_METERS); // v² = 2·a·d → stops after COAST_METERS
    let speed = startSpeed;
    let coasted = 0;
    let last = performance.now();

    function step(now) {
        if (version !== raceVersion) return;   // a new race started; stop coasting
        const dt = Math.min((now - last) / 1000, 0.1);
        last = now;

        speed = Math.max(0, speed - decel * dt);
        coasted = Math.min(coasted + speed * dt, COAST_METERS);
        for (const bot of bots) bot.update(now, dt, TRACK_METERS);

        setRaceState(TRACK_METERS + coasted, speed);
        setBotStates(bots.map((b) => b.toState()));

        if (speed > 0 || bots.some((b) => b.isMoving())) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
}

async function showCountdown() {
    const overlay = searchID('countdown-overlay');
    const text = searchID('countdown-text');

    overlay.hidden = false;

    const steps = ['GET READY!', '3', '2', '1', 'GO!'];

    for (const step of steps) {
        text.textContent = step;
        text.classList.toggle('go', step === 'GO!');

        announce('race:countdown', { step });

        // Restart the animation for each countdown step
        text.classList.remove('pop');
        void text.offsetWidth;
        text.classList.add('pop');

        await new Promise(resolve =>
            setTimeout(resolve, step === 'GO!' ? 500 : 1000)
        );
    }

    overlay.hidden = true;
}

async function startRace() {

    if (localStorage.getItem('difficulty') === 'recommended' && !isGuest()) {
        const profile = await requireLogin();
    if (!profile) throw new Error('Not logged in');
    difficultQuestions = await loadRecommendedQuestions(profile.id);
    if (difficultQuestions.length === 0) {
        localStorage.setItem('difficulty', 'easy');
    }
    }
    else {
        difficultQuestions = [];
    }
    raceVersion++;

    distance = 0;
    effect = null;
    lastTime = null;
    racing = false;

    totalTime = 0;
    // raceStartTime = performance.now();
    endingPlace = 1;
    correctAnswers = 0;
    wrongAnswers = 0;
    unansweredQuestions = 0;
    bots = BotFactory.createBotsForLanes(3);

    // Unlock the Fire Boost if the player owns at least one (or if in TEST_MODE)
    fireBoostUnlocked = TEST_MODE || speedBoostsOwned > 0;

    fireBoostEndsAt = 0;
    fireBoostCooldownEndsAt = 0;

    const fireButton = searchID('fire-boost');

    fireButton.disabled = !fireBoostUnlocked;
    fireButton.classList.toggle('ready', fireBoostUnlocked);
    fireButton.textContent = '🔥';

    // Make sure any flame from a previous race is off
    deactivateFlame();

    // Activate the chosen flame strategy for this race
    setFlameStrategy(flameStrategyFactory());

    // Activate the chosen freeze strategy for this race.
    // NOTE: pass the factory function (not an instance) so each bot lane
    // gets its own independent strategy instance.
    setFreezeStrategy(freezeStrategyFactory);

    // Reset and enable the Slow Down button if the player owns one (or if in TEST_MODE)
    slowdownCooldownEndsAt = 0;

    if (TEST_MODE) slowdownsOwned = Math.max(slowdownsOwned, 1);

    const slowdownButton = searchID('slowdown');

    slowdownButton.disabled = slowdownsOwned <= 0 || slowdownBusy;
    slowdownButton.classList.toggle('ready', !slowdownButton.disabled);
    slowdownButton.textContent = '❄️';

    // Reset Amulet activation for the new race
    amuletArmed = false;
    amuletBusy = false;

    const amuletButton = searchID('amulet');

    amuletButton.disabled = amuletsOwned <= 0;
    amuletButton.classList.toggle('ready', !amuletButton.disabled);
    amuletButton.textContent = '🛡️';
    resetRace3D();

    // Prepare the race without starting gameplay
    timer.stop();
    searchID('answer').disabled = true;
    searchID('popup').hidden = true;
    fireButton.disabled = true;
    slowdownButton.disabled = true;
    amuletButton.disabled = true;
    
    say('');
    render(0);
    
    // Wait for the countdown to finish
    await showCountdown();
    
    // Start the race
    racing = true;
    raceStartTime = performance.now();
    
    searchID('answer').disabled = false;
    fireButton.disabled = !fireBoostUnlocked;
    slowdownButton.disabled = slowdownsOwned <= 0 || slowdownBusy;
    amuletButton.disabled = amuletsOwned <= 0;
    
    render(BASE_SPEED);
    newQuestion();
    timer.start();
    startMusic();
    requestAnimationFrame(frame);
}


const OPERATION_ORDER = ['addition', 'subtraction', 'multiplication', 'division'];

async function saveRaceResults(results) {
    console.count('saveRaceResults called');
    // Guests do not have an account to save results to.
    if (isGuest()) return true;

    try {
        // Get the currently logged-in player.
        const { data: { session }, error: authError } =
            await db.auth.getSession();

        if (authError) throw authError;

        if (!session) {
            throw new Error('No active login session.');
        }

        // Get the level the player raced on. Single-operation races count
        // toward that operation's leaderboard; mixed races (e.g.
        // "addition, division") are saved but skipped by the leaderboard.
        const selected = JSON.parse(
            localStorage.getItem('operation') || '["addition"]'
        );
        // Always save in the same order so a combo is spelled one way.
        const operation = OPERATION_ORDER
            .filter(op => selected.includes(op))
            .join(', ') || 'addition';
        const difficulty = localStorage.getItem('difficulty') || 'easy';

        // Save the completed race to Supabase. A database trigger copies it
        // into personal_bests if it beats the player's best time.
        const { error } = await db.from('race_results').insert({
            user_id: session.user.id,
            finish_time: results.finishTime,
            correct: results.correct,
            wrong: results.wrong,
            timeouts: results.timeouts,
            operation,
            difficulty
        });

        if (error) throw error;

        console.log('Race results saved successfully!');
        return true;

    } catch (error) {
        console.error('Could not save race results:', error);
        return false;
    }
}


function finishRace() {
    racing = false;
    deactivateFlame();

    // Disable and reset the ability buttons
    const slowdownButton = searchID('slowdown');
    const amuletButton = searchID('amulet');

    slowdownButton.disabled = true;
    slowdownButton.classList.remove('ready');

    amuletArmed = false;
    amuletBusy = false;
    amuletButton.disabled = true;
    amuletButton.classList.remove('ready');
    amuletButton.textContent = '🛡️';

    stopMusic();
    timer.stop();

    totalTime = Number(
        ((performance.now() - raceStartTime) / 1000).toFixed(2)
    );

    searchID('answer').disabled = true;
    // Hide the question timer and the answer box once the line is crossed
    searchID('answer-form').style.display = 'none';
    const timerBar = searchID('timer-bar');
    (timerBar.parentElement ?? timerBar).style.display = 'none';
    say('');

    // The popup (restart / results buttons) is no longer shown.

    localStorage.setItem('correctAnswers', correctAnswers);
    localStorage.setItem('wrongAnswers', wrongAnswers);
    localStorage.setItem('unansweredQuestions', unansweredQuestions);

    const totalQuestions = correctAnswers + wrongAnswers + unansweredQuestions;
    const score = totalQuestions > 0
        ? Math.round((correctAnswers / totalQuestions) * 100)
        : 0;
    localStorage.setItem('raceScore', score);

    endingPlace = 1 + bots.filter(bot => bot.finished).length;
    localStorage.setItem('resultsPlace', endingPlace);

    lastRaceResults = {
        finishTime: totalTime,
        correct: correctAnswers,
        wrong: wrongAnswers,
        timeouts: unansweredQuestions
    };

    raceSavePromise = saveRaceResults(lastRaceResults);
    activateConfetti();
    announce('race:finished', { meters: distance });

    goToPerformanceScreen();
}

// Wait for the save to finish AND for the delay to pass (they run in
// parallel), then go to the performance screen.
async function goToPerformanceScreen() {
    const delay = new Promise(resolve =>
        setTimeout(resolve, FINISH_REDIRECT_DELAY_MS)
    );

    let saved = await raceSavePromise;

    // If the first save failed, try once more.
    if (!saved && lastRaceResults) {
        raceSavePromise = saveRaceResults(lastRaceResults);
        saved = await raceSavePromise;
    }

    if (!saved) {
        console.error('Race results could not be saved before leaving the race.');
    }

    await delay;
    window.location.href = 'performance-screen.HTML';
}


searchID('fire-boost').addEventListener('click', async () => {
    if (!racing || !fireBoostUnlocked) return;

    // In TEST_MODE, we don't care if they own 0 boosts
    if (!TEST_MODE && speedBoostsOwned <= 0) return;

    const now = performance.now();
    const currentRaceVersion = raceVersion;

    // Prevent using the boost during cooldown
    if (now < fireBoostCooldownEndsAt) return;

    const fireButton = searchID('fire-boost');

    // Disable the button while processing
    fireButton.disabled = true;
    fireButton.classList.remove('ready');

    if (TEST_MODE) {
        // --- TEST MODE BYPASS ---
        // Skip the Supabase RPC entirely so we don't deduct a real boost.
        await new Promise(resolve => setTimeout(resolve, 100)); // Fake network delay
    } else {
        // --- LIVE MODE ---
        // Deduct one boost from Supabase
        const { data, error } = await db.rpc('use_speed_boost');

        if (error) {
            console.error('Could not use speed boost:', error.message);
            fireButton.disabled = false;
            fireButton.classList.add('ready');
            searchID('answer').focus();
            return;
        }

        // Update the player's remaining boosts
        speedBoostsOwned = data;
        fireBoostUnlocked = speedBoostsOwned > 0;
    }

    // Don't activate if the race ended or restarted
    if (!racing || currentRaceVersion !== raceVersion) return;

    const boostTime = performance.now();

    // Activate Fire Boost for 3 seconds
    fireBoostEndsAt = boostTime + FIRE_BOOST_DURATION;

    // Start the cooldown
    fireBoostCooldownEndsAt = boostTime + FIRE_BOOST_COOLDOWN;

    // Display cooldown
    fireButton.textContent = Math.ceil(FIRE_BOOST_COOLDOWN / 1000);

    // Light the flame on the marble for the boost duration
    activateFlame();

    // Keep the answer box focused
    searchID('answer').focus();
});

// Amulet protection ability
searchID('amulet').addEventListener('click', () => {
    if (!racing || amuletsOwned <= 0 || amuletArmed || amuletBusy) return;

    amuletArmed = true;

    const amuletButton = searchID('amulet');
    amuletButton.textContent = '🛡️';
    amuletButton.classList.add('ready');

    say('Amulet protection activated!', 'ok');
    searchID('answer').focus();
});

// Slow Down ability
searchID('slowdown').addEventListener('click', async () => {
    if (!racing || slowdownBusy || slowdownsOwned <= 0) return;

    // In TEST_MODE, we don't care if they own 0 slowdowns
    if (!TEST_MODE && slowdownsOwned <= 0) return;

    const now = performance.now();
    const currentRaceVersion = raceVersion;

    // Prevent use during cooldown
    if (now < slowdownCooldownEndsAt) return;

    // Find the furthest unfinished bot
    const furthestBot = bots
        .filter(bot => !bot.finished)
        .sort((a, b) => b.distance - a.distance)[0];

    if (!furthestBot) return;

    const slowdownButton = searchID('slowdown');

    slowdownBusy = true;
    slowdownButton.disabled = true;
    slowdownButton.classList.remove('ready');

    if (TEST_MODE) {
        // --- TEST MODE BYPASS ---
        // Skip the Supabase RPC entirely so we don't deduct a real slowdown.
        await new Promise(resolve => setTimeout(resolve, 100)); // Fake network delay
    } else {
        // --- LIVE MODE ---
        // Deduct one slowdown from Supabase
        const { data, error } = await db.rpc('use_slowdown');

        if (error) {
            console.error('Could not use slowdown:', error.message);

            slowdownBusy = false;
            slowdownButton.disabled = !racing || slowdownsOwned <= 0;
            slowdownButton.classList.toggle('ready', !slowdownButton.disabled);
            return;
        }

        // Update the remaining inventory
        slowdownsOwned = data;
    }

    slowdownBusy = false;

    // Make sure the race has not ended or restarted
    if (!racing || currentRaceVersion !== raceVersion) {
        slowdownButton.disabled = !racing || slowdownsOwned <= 0;
        slowdownButton.classList.toggle('ready', !slowdownButton.disabled);
        return;
    }

    const slowdownTime = performance.now();

    // Apply the slowdown effect to the bot's movement
    furthestBot.applySlowdown(slowdownTime, SLOWDOWN_DURATION);

    // Show the freeze animation on that bot's marble
    const frozenLane = furthestBot.laneIndex;
    activateFreeze(frozenLane);

    // Hide the freeze animation when the slow down ends
    setTimeout(() => {
        deactivateFreeze(frozenLane);
    }, SLOWDOWN_DURATION);

    // Start the cooldown
    slowdownCooldownEndsAt = slowdownTime + SLOWDOWN_COOLDOWN;

    slowdownButton.textContent = Math.ceil(SLOWDOWN_COOLDOWN / 1000);

    searchID('answer').focus();
});

// Keyboard shortcuts: W = Fire Boost, S = Slow Down, Q = Amulet
document.addEventListener('keydown', (e) => {
    if (!racing || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;

    const key = e.key.toLowerCase();
    if (key === 'w') {
        e.preventDefault(); // keep the letter out of the answer box
        searchID('fire-boost').click();
    } else if (key === 's') {
        e.preventDefault();
        searchID('slowdown').click();
    } else if (key === 'q') {
        e.preventDefault();
        searchID('amulet').click();
    }
});


// Record failed questions in Supabase
async function recordQuestionFailure(question) {
    if (TEST_MODE || isGuest() || !question) return;

    try {
        const { error } = await db.rpc('record_question_failure', {
            p_num1: question.num1,
            p_symbol: question.symbol,
            p_num2: question.num2
        });

        if (error) throw error;

    } catch (error) {
        console.error('Could not record question failure:', error);
    }
}

function newQuestion() {
    current = generateQuestion(difficultQuestions);
    searchID('q-num1').textContent = current.num1;
    searchID('q-symbol').textContent = current.symbol;
    searchID('q-num2').textContent = current.num2;
    searchID('answer').value = '';
    searchID('answer').focus();
    announce('question:shown', current);
}

function onTimeUp() {
    if (!racing) return;
    unansweredQuestions++;
    recordQuestionFailure(current);
    say('', 'error'); // clear first so the amulet message isn't wiped
    applySlowdownOrUseAmulet();
    searchID('answer').value = '';
    searchID('answer').focus();
    announce('timer:expired');
    timer.start();   // same question, fresh time
}
const LOW_TIME_MS = 1000;

class TimerBar {
    constructor(barElement) {
        this.barElement = barElement;
    }

    onTick(msLeft, totalMs) {
        const ratio = msLeft / totalMs;            // 1 = full time, 0 = expired
        this.barElement.style.width = (ratio * 100) + '%';

        // Green (full) -> yellow (half) -> red (empty).
        // Hue goes 120deg (green) down to 0deg (red).
        const hue = Math.round(120 * ratio);
        this.barElement.style.background = `hsl(${hue}, 85%, 45%)`;

        // Glow color follows the hue; glow strength grows as time runs out.
        this.barElement.style.setProperty('--bar-hue', hue);
        this.barElement.style.setProperty('--glow-strength', (1 - ratio).toFixed(3));

        // Pulse when nearly out of time
        this.barElement.classList.toggle('low', msLeft <= LOW_TIME_MS);
    }
}

class TimeoutPenalty {
    onExpire() {
        onTimeUp();
    }
}

const timer = new QuestionTimer(QUESTION_SECONDS);
timer.subscribe(new TimerBar(searchID('timer-bar')));
timer.subscribe(new TimeoutPenalty());


searchID('answer-form').addEventListener('submit', (e) => {
    e.preventDefault();

    if (!racing) return;

    const raw = searchID('answer').value;

    // Reject empty input, spaces, letters, special characters,
    // decimals, and multiple numbers.
    if (!/^-?\d+$/.test(raw)) {
        say('Invalid input! Enter one whole number.', 'error');
        searchID('answer').value = '';
        searchID('answer').focus();
        return;
    }

    // Convert the valid input into a number.
    const playerAnswer = Number(raw);

    // Prevent unsafe or invalid numeric values.
    if (!Number.isSafeInteger(playerAnswer)) {
        say('Invalid input! Enter a valid whole number.', 'error');
        searchID('answer').value = '';
        searchID('answer').focus();
        return;
    }

    if (playerAnswer === current.answer) {
        timer.stop();
        applyEffect(BOOST_SPEED);
        say('', 'ok');
        correctAnswers++;

        announce('question:answered', { correct: true });
        newQuestion();
        timer.start();
    } else {
        say('', 'error');
        applySlowdownOrUseAmulet();
        wrongAnswers++;
        recordQuestionFailure(current);
        announce('question:answered', { correct: false });
        searchID('answer').value = '';
        searchID('answer').focus();
    }
});


// Look up the player's equipped shop items first, so the 3D scene loads them directly
// instead of showing the default images and then swapping.
let equippedImages = {};
if (REQUIRE_LOGIN) {//start if logged in
    const profile = await requireLogin();
    if (!profile) throw new Error('Not logged in');   // requireLogin is already redirecting

    // In TEST_MODE, fake owning 1 of each so both buttons are ready
    speedBoostsOwned = TEST_MODE ? 1 : (profile.speed_boosts ?? 0);
    slowdownsOwned   = TEST_MODE ? 1 : (profile.slowdowns ?? 0);
    amuletsOwned     = TEST_MODE ? 1 : (profile.amulets ?? 0);
    equippedImages = await getEquippedImages(profile);
}

// race3d.js draws the track, marble, finish line and camera into the canvas.
// This file only tells it how far the marble has gone and how fast it's moving.
// Wait until every texture is loaded and the first frame is drawn before showing the page.
await initRace3D(searchID('canvas'), { trackMeters: TRACK_METERS, baseSpeed: BASE_SPEED, images: equippedImages });
document.body.classList.remove('loading');
startRace();//starts the race once everything is rendered