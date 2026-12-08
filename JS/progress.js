
import { db } from './supabase.js';
import { requireLogin, isGuest } from './auth.js';

// Stores all the player's completed races.
let raceResults = [];

const PAGE_SIZE = 10;

// Only the most recent races are kept and shown. The database also trims
// anything older (see docs/sql/keep-last-30-races.sql), so keep these in sync.
const MAX_RACES = 30;

let currentPage = 1;
let totalPages = 1;

// Stores questions the player frequently struggles with.
let difficultQuestions = [];

let questionsCurrentPage = 1;
let questionsTotalPages = 1;
let currentUserId = null;

// Calculate the score for one race.
function calculateScore(race) {
    const total = race.correct + race.wrong + race.timeouts;

    if (total === 0) return 0;

    return Math.round((race.correct / total) * 100);
}

// Update the three summary cards.
function showSummary() {
    const totalRaces = raceResults.length;

    document.getElementById('total-races').textContent = totalRaces;

    if (totalRaces === 0) {
        document.getElementById('average-score').textContent = '--%';
        document.getElementById('latest-score').textContent = '--%';
        return;
    }

    const scores = raceResults.map(calculateScore);

    const average = Math.round(
        scores.reduce((sum, score) => sum + score, 0) / totalRaces
    );

    document.getElementById('average-score').textContent = `${average}%`;
    document.getElementById('latest-score').textContent = `${scores[0]}%`;
}



function showRaceHistory() {
    const history = document.getElementById('race-history');

    // Clear the table before displaying the current page.
    history.innerHTML = '';

    if (raceResults.length === 0) {
        const row = history.insertRow();
        const cell = row.insertCell();

        cell.colSpan = 5;
        cell.textContent = 'No race history yet.';

    } else {
        // Find where the current page starts.
        const start = (currentPage - 1) * PAGE_SIZE;

        // Get only the races for this page.
        const racesOnPage = raceResults.slice(
            start,
            start + PAGE_SIZE
        );

        racesOnPage.forEach((race) => {
            const row = history.insertRow();

            const date = new Date(
                race.finished_at
            ).toLocaleDateString();

            const values = [
                date,
                `${calculateScore(race)}%`,
                race.correct,
                race.wrong,
                race.timeouts
            ];

            values.forEach((value) => {
                const cell = row.insertCell();
                cell.textContent = value;
            });
        });
    }

    // Update pagination controls.
    document.getElementById('page-info').textContent =
        `Page ${currentPage} of ${totalPages}`;

    document.getElementById('prev-page').disabled =
        currentPage === 1;

    document.getElementById('next-page').disabled =
        currentPage === totalPages;
}

// Calculate the correct answer for a stored question.
function calculateCorrectAnswer(question) {
    const { num1, symbol, num2 } = question;

    switch (symbol) {
        case '+':
            return num1 + num2;
        case '-':
            return num1 - num2;
        case '*':
            return num1 * num2;
        case '/':
            return num2 !== 0 ? num1 / num2 : 'N/A';
        default:
            return 'N/A';
    }
}

// Mark a question as no longer difficult, then refresh the table.
async function removeDifficultQuestion(question, button) {
    button.disabled = true;

    try {
        const { data, error } = await db
    .from('question_history')
    .delete()
    .eq('user_id', currentUserId)
    .eq('num1', question.num1)
    .eq('symbol', question.symbol)
    .eq('num2', question.num2)
    .select();

        if (error) throw error;

        // An update blocked by row-level security returns no error but no rows.
        if (!data || data.length === 0) {
            throw new Error('No rows were updated (check the UPDATE policy).');
        }

        difficultQuestions = difficultQuestions.filter((q) => q !== question);

        questionsTotalPages = Math.max(
            1,
            Math.ceil(difficultQuestions.length / PAGE_SIZE)
        );

        // If the last item on the page was removed, step back a page.
        if (questionsCurrentPage > questionsTotalPages) {
            questionsCurrentPage = questionsTotalPages;
        }

        showDifficultQuestions();

    } catch (error) {
        console.error('Could not remove question:', error);
        button.disabled = false;
        alert('Could not remove that question. Please try again.');
    }
}

// Display difficult questions for the current page.
function showDifficultQuestions() {
    const table = document.getElementById('difficult-questions');

    table.innerHTML = '';

    if (difficultQuestions.length === 0) {
        const row = table.insertRow();
        const cell = row.insertCell();

        cell.colSpan = 4;
        cell.textContent = 'No difficult questions recorded yet.';
    } else {
        const start = (questionsCurrentPage - 1) * PAGE_SIZE;

        const questionsOnPage = difficultQuestions.slice(
            start,
            start + PAGE_SIZE
        );

        questionsOnPage.forEach((question) => {
            const row = table.insertRow();

            const values = [
                `${question.num1} ${question.symbol} ${question.num2}`,
                question.failure_count,
                calculateCorrectAnswer(question)
            ];

            values.forEach((value) => {
                const cell = row.insertCell();
                cell.textContent = value;
            });

            // Remove button
            const buttonCell = row.insertCell();
            const removeBtn = document.createElement('button');

            removeBtn.type = 'button';
            removeBtn.textContent = 'Remove';
            removeBtn.setAttribute(
                'aria-label',
                `Remove ${question.num1} ${question.symbol} ${question.num2}`
            );
            removeBtn.addEventListener('click', () => {
                removeDifficultQuestion(question, removeBtn);
            });

            buttonCell.appendChild(removeBtn);
        });
    }

    // Update pagination controls.
    document.getElementById('questions-page-info').textContent =
        `Page ${questionsCurrentPage} of ${questionsTotalPages}`;

    document.getElementById('questions-prev-page').disabled =
        questionsCurrentPage === 1;

    document.getElementById('questions-next-page').disabled =
        questionsCurrentPage === questionsTotalPages;
}

let scoreChart = null;

function showProgressGraph() {
    const canvas = document.getElementById('score-chart');
    const message = document.getElementById('chart-message');

    // Display a message if the player has no saved races.
    if (raceResults.length === 0) {
        canvas.hidden = true;
        message.hidden = false;
        return;
    }

    canvas.hidden = false;
    message.hidden = true;

    // Supabase returns newest races first.
    // Reverse a copy so the graph goes oldest to newest.
    const races = [...raceResults].reverse();

    const labels = races.map((race, index) => `Race ${index + 1}`);
    const scores = races.map(calculateScore);

    // Remove the previous chart before creating a new one.
    if (scoreChart) {
        scoreChart.destroy();
    }

    scoreChart = new Chart(canvas, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'Score (%)',
                data: scores,
                borderColor: '#fca311',
                backgroundColor: 'rgba(252, 163, 17, 0.15)',
                borderWidth: 3,
                tension: 0.3,
                pointRadius: 5,
                pointHoverRadius: 7,
                fill: true
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    min: 0,
                    max: 100,
                    title: {
                        display: true,
                        text: 'Score (%)'
                    }
                },
                x: {
                    title: {
                        display: true,
                        text: 'Race Number'
                    }
                }
            },
            plugins: {
                legend: {
                    display: false
                }
            }
        }
    });
}

// Retrieve the player's difficult questions from Supabase.
async function loadDifficultQuestions(userId) {
    currentUserId = userId;
    try {
        const { data, error } = await db
            .from('question_history')
            .select('num1, symbol, num2, failure_count')
            .eq('user_id', userId)
            .eq('is_difficult', true)
            .order('failure_count', { ascending: false });

        if (error) throw error;

        difficultQuestions = data || [];

        questionsCurrentPage = 1;
        questionsTotalPages = Math.max(
            1,
            Math.ceil(difficultQuestions.length / PAGE_SIZE)
        );

        showDifficultQuestions();

    } catch (error) {
        console.error('Could not load difficult questions:', error);

        const table = document.getElementById('difficult-questions');
        table.innerHTML = '';

        const row = table.insertRow();
        const cell = row.insertCell();

        cell.colSpan = 4;
        cell.textContent = 'Could not load questions.';

        document.getElementById('questions-prev-page').disabled = true;
        document.getElementById('questions-next-page').disabled = true;
    }
}

// Retrieve the player's races from Supabase.
async function loadProgress() {
    try {
        const profile = await requireLogin();

        if (!profile) return;

        // Guest players don't have saved race history.
        if (isGuest()) {
            showSummary();
            showRaceHistory();
            showProgressGraph();
            showDifficultQuestions();

            document.querySelector('#difficult-questions td').textContent =
                'Log in to track and review your difficult questions.';


            return;
        }

        const { data, error } = await db
            .from('race_results')
            .select('id, finished_at, correct, wrong, timeouts')
            .eq('user_id', profile.id)
            .order('finished_at', { ascending: false })
            .limit(MAX_RACES);

        if (error) throw error;

        raceResults = data || [];

        currentPage = 1;
        totalPages = Math.max(
            1,
            Math.ceil(raceResults.length / PAGE_SIZE)
        );

        showSummary();
        showRaceHistory();
        showProgressGraph();

        await loadDifficultQuestions(profile.id);

        console.log('Race history loaded:', raceResults);

    } catch (error) {
        console.error('Could not load progress:', error);
        document.getElementById('average-score').textContent = 'Error';
        document.getElementById('latest-score').textContent = 'Error';
        document.getElementById('total-races').textContent = '--';
    }
}

const progressTab = document.getElementById('progress-tab');
const historyTab = document.getElementById('history-tab');
const questionsTab = document.getElementById('questions-tab');

const progressSection = document.getElementById('progress-section');
const historySection = document.getElementById('history-section');
const questionsSection = document.getElementById('questions-section');

// Show Score Progress.
progressTab.addEventListener('click', () => {
    progressSection.hidden = false;
    historySection.hidden = true;
    questionsSection.hidden = true;

    progressTab.classList.add('active');
    historyTab.classList.remove('active');
    questionsTab.classList.remove('active');
});

// Show Race History.
historyTab.addEventListener('click', () => {
    progressSection.hidden = true;
    historySection.hidden = false;
    questionsSection.hidden = true;

    historyTab.classList.add('active');
    progressTab.classList.remove('active');
    questionsTab.classList.remove('active');
});

// Show Questions to Practice.
questionsTab.addEventListener('click', () => {
    progressSection.hidden = true;
    historySection.hidden = true;
    questionsSection.hidden = false;

    questionsTab.classList.add('active');
    progressTab.classList.remove('active');
    historyTab.classList.remove('active');
});

document.getElementById('prev-page').addEventListener('click', () => {
    if (currentPage > 1) {
        currentPage--;
        showRaceHistory();
    }
});

document.getElementById('next-page').addEventListener('click', () => {
    if (currentPage < totalPages) {
        currentPage++;
        showRaceHistory();
    }
});

// Navigate to the previous page of difficult questions.
document.getElementById('questions-prev-page').addEventListener('click', () => {
    if (questionsCurrentPage > 1) {
        questionsCurrentPage--;
        showDifficultQuestions();
    }
});

// Navigate to the next page of difficult questions.
document.getElementById('questions-next-page').addEventListener('click', () => {
    if (questionsCurrentPage < questionsTotalPages) {
        questionsCurrentPage++;
        showDifficultQuestions();
    }
});

loadProgress();
