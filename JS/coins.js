// when they cross the finish line. Listens to the events game.js announces
import { db } from './supabase.js';
import { isGuest } from './auth.js';
console.log('coins.js loaded');

// Display only — the server (finish_race in sql/race_sessions.sql) decides the real payout
const COINS_PER_CORRECT = 1;
const FINISH_BONUS = 5;

let correctThisRace = 0;
let raceIdPromise = null;   // resolves to the race_sessions id from start_race

// Ask the server to open a race session so it can time the race and pay out only once
function beginRaceSession() {
    correctThisRace = 0;
    if (isGuest()) return;

    raceIdPromise = db.rpc('start_race').then(({ data, error }) => {
        if (error) {
            console.error('Could not start race session:', error.message);
            return null;
        }
        return data;
    });
}

// game.js starts the first race as soon as the page loads
beginRaceSession();

document.addEventListener('race:restart', beginRaceSession);

document.addEventListener('question:answered', (e) => {
    if (e.detail.correct) {
        correctThisRace++;
    }
});

// save to the database
document.addEventListener('race:finished', async () => {
    const earned = correctThisRace * COINS_PER_CORRECT + FINISH_BONUS;
    localStorage.setItem("coinsEarned", earned);
    if (isGuest()) return;

    const raceId = await raceIdPromise;
    raceIdPromise = null;   // a session can only be claimed once
    if (!raceId) return;

    // Calls finish_race in Supabase (see sql/race_sessions.sql)
    const { data: newTotal, error } = await db.rpc('finish_race', {
        p_race_id: raceId,
        p_correct: correctThisRace,
    });

    if (error) {
        console.error('Could not save coins:', error.message);
        return;
    }

    document.dispatchEvent(new CustomEvent('coins:saved', { detail: { earned, total: newTotal } }));
});
