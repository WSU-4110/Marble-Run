// Saves finished races to Supabase without losing them.
//
// A race is first written to localStorage as "pending", then uploaded. It is
// only removed from localStorage once the database confirms it. If the upload
// fails (bad Wi-Fi, Supabase down, tab closed), it is retried the next time
// flushPendingRaces() runs (on the start page and the racing page).
//
// Each race carries a client_race_id. The database has a unique constraint on
// it (see docs/sql/race-results-client-id.sql), so retrying a race that was
// actually saved can never create a second row.
import { db } from './supabase.js';
import { isGuest } from './auth.js';

const PENDING_KEY = 'mmr-pending-races';
const MAX_PENDING = 30;            // matches MAX_RACES in progress.js
const UNIQUE_VIOLATION = '23505';  // Postgres error code: row with this client_race_id already exists

const OPERATION_ORDER = ['addition', 'subtraction', 'multiplication', 'division'];

function readPending() {
    try {
        const list = JSON.parse(localStorage.getItem(PENDING_KEY) || '[]');
        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
}

function writePending(list) {
    localStorage.setItem(PENDING_KEY, JSON.stringify(list.slice(-MAX_PENDING)));
}

function removePending(clientRaceId) {
    writePending(readPending().filter(race => race.client_race_id !== clientRaceId));
}

// crypto.randomUUID only exists on https / localhost, so fall back if needed.
function newRaceId() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;   // version 4
    bytes[8] = (bytes[8] & 0x3f) | 0x80;   // variant
    const hex = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// The level the player raced on, read now so a later retry can't pick up a
// different setting. Single-operation races count toward that operation's
// leaderboard; mixed races are saved but skipped by the leaderboard.
function currentLevel() {
    let selected;
    try {
        selected = JSON.parse(localStorage.getItem('operation') || '["addition"]');
    } catch {
        selected = ['addition'];
    }
    // Always save in the same order so a combo is spelled one way.
    const operation = OPERATION_ORDER.filter(op => selected.includes(op)).join(', ') || 'addition';
    const difficulty = localStorage.getItem('difficulty') || 'easy';
    return { operation, difficulty };
}

// Record a finished race for this player. Guests have nothing to save.
export function queueRaceResult(userId, { finishTime, correct, wrong, timeouts }) {
    if (isGuest() || !userId) return;

    const pending = readPending();
    pending.push({
        client_race_id: newRaceId(),
        user_id: userId,
        finish_time: finishTime,
        correct,
        wrong,
        timeouts,
        ...currentLevel(),
    });
    writePending(pending);
}

async function upload(race) {
    // A database trigger copies the race into personal_bests if it beats the player's best time.
    const { error } = await db.from('race_results').insert(race);
    if (error && error.code !== UNIQUE_VIOLATION) throw error;   // a duplicate means it's already saved
}

let flushing = null;

// Upload every pending race that belongs to the logged-in player.
// Resolves true if none of theirs are left waiting.
export function flushPendingRaces() {
    if (!flushing) {
        flushing = doFlush().finally(() => { flushing = null; });
    }
    return flushing;
}

async function doFlush() {
    if (isGuest()) return true;

    try {
        const { data: { session }, error } = await db.auth.getSession();
        if (error) throw error;
        if (!session) return false;   // keep them until this player logs in again

        // Races from another account on this browser wait for that account.
        const mine = readPending().filter(race => race.user_id === session.user.id);

        let allSaved = true;
        for (const race of mine) {
            try {
                await upload(race);
                removePending(race.client_race_id);
            } catch (error) {
                console.error('Could not save race results (will retry later):', error);
                allSaved = false;
            }
        }
        return allSaved;
    } catch (error) {
        console.error('Could not save race results (will retry later):', error);
        return false;
    }
}
