import { db } from './supabase.js';
import { requireLogin, isGuest } from './auth.js';

// How many players each board shows.
const TOP_N = 10;

const DIFFICULTY_LABELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const OPERATION_LABELS = {
    addition: 'Addition',
    subtraction: 'Subtraction',
    multiplication: 'Multiplication',
    division: 'Division',
};

const ui = {
    difficultyTabs: document.querySelectorAll('#difficulty-tabs .tab-btn'),
    operationTabs: document.querySelectorAll('#operation-tabs .tab-btn'),
    title: document.getElementById('board-title'),
    body: document.getElementById('leaderboard-body'),
    myBest: document.getElementById('my-best'),
};

let profile = null;

// Open on the level the player last picked, so they see the board they race on.
let selected = {
    difficulty: localStorage.getItem('difficulty') || 'easy',
    operation: (JSON.parse(localStorage.getItem('operation')) || ['addition'])[0] || 'addition',
};

function formatTime(seconds) {
    return `${Number(seconds).toFixed(2)}s`;
}

function formatDate(value) {
    return new Date(value).toLocaleDateString();
}

// One full-width message row (loading, empty, error).
function showMessage(text) {
    ui.body.innerHTML = '';
    const cell = ui.body.insertRow().insertCell();
    cell.colSpan = 6;
    cell.textContent = text;
}

function highlightTabs() {
    ui.difficultyTabs.forEach(btn =>
        btn.classList.toggle('active', btn.dataset.difficulty === selected.difficulty));
    ui.operationTabs.forEach(btn =>
        btn.classList.toggle('active', btn.dataset.operation === selected.operation));

    ui.title.textContent =
        `${DIFFICULTY_LABELS[selected.difficulty]} · ${OPERATION_LABELS[selected.operation]}`;
}

function showRows(rows) {
    ui.body.innerHTML = '';

    if (rows.length === 0) {
        showMessage('No races on this level yet. Be the first!');
        return;
    }

    rows.forEach((entry, index) => {
        const row = ui.body.insertRow();
        if (profile && entry.user_id === profile.id) row.classList.add('me');

        // textContent (not innerHTML) because display names are player-typed.
        [
            index + 1,
            entry.display_name,
            formatTime(entry.best_time),
            entry.correct,
            entry.wrong + entry.timeouts,
            formatDate(entry.achieved_at),
        ].forEach(value => {
            row.insertCell().textContent = value;
        });
    });
}

// Show the player's own best on this board, with their rank if they're outside the top N.
async function showMyBest(topRows) {
    ui.myBest.textContent = '';

    if (!profile || isGuest()) {
        ui.myBest.textContent = 'Log in to get on the leaderboard.';
        return;
    }

    if (topRows.some(entry => entry.user_id === profile.id)) return;

    const { data: mine, error } = await db
        .from('personal_bests')
        .select('best_time')
        .eq('user_id', profile.id)
        .eq('difficulty', selected.difficulty)
        .eq('operation', selected.operation)
        .maybeSingle();

    if (error) throw error;

    if (!mine) {
        ui.myBest.textContent = 'You have no time on this level yet.';
        return;
    }

    // Rank = number of players strictly faster + 1.
    const { count, error: countError } = await db
        .from('personal_bests')
        .select('user_id', { count: 'exact', head: true })
        .eq('difficulty', selected.difficulty)
        .eq('operation', selected.operation)
        .lt('best_time', mine.best_time);

    if (countError) throw countError;

    ui.myBest.textContent = `Your best: ${formatTime(mine.best_time)} (rank #${count + 1})`;
}

async function loadBoard() {
    highlightTabs();
    showMessage('Loading…');

    // Remember which board was asked for, so a slow response for an old
    // board can't overwrite a newer one.
    const request = { ...selected };

    try {
        const { data, error } = await db
            .from('personal_bests')
            .select('user_id, display_name, best_time, correct, wrong, timeouts, achieved_at')
            .eq('difficulty', request.difficulty)
            .eq('operation', request.operation)
            // Ties go to whoever set the time first.
            .order('best_time', { ascending: true })
            .order('achieved_at', { ascending: true })
            .limit(TOP_N);

        if (error) throw error;
        if (request.difficulty !== selected.difficulty || request.operation !== selected.operation) return;

        showRows(data || []);
        await showMyBest(data || []);
    } catch (error) {
        console.error('Could not load leaderboard:', error);
        showMessage('Could not load the leaderboard. Try again later.');
    }
}

ui.difficultyTabs.forEach(btn => btn.addEventListener('click', () => {
    selected.difficulty = btn.dataset.difficulty;
    loadBoard();
}));

ui.operationTabs.forEach(btn => btn.addEventListener('click', () => {
    selected.operation = btn.dataset.operation;
    loadBoard();
}));

async function init() {
    profile = await requireLogin();
    if (!profile) return;

    // Guard against stale values from older saves.
    if (!DIFFICULTY_LABELS[selected.difficulty]) selected.difficulty = 'easy';
    if (!OPERATION_LABELS[selected.operation]) selected.operation = 'addition';

    loadBoard();
}

init();
