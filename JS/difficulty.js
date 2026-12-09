import { isGuest } from './auth.js';

const form = document.getElementById('level-form');

form.addEventListener('submit', (event) => {
    event.preventDefault();

    const checkedDifficulty = document.querySelector('input[name="difficulty"]:checked');

// If nothing is ticked, keep the existing saved value (e.g. "recommended").
const difficulty = checkedDifficulty
    ? checkedDifficulty.value
    : (localStorage.getItem('difficulty') || 'easy');

    const operationInput = document.querySelectorAll(
        'input[name="operation"]:checked'
    );

    const operations = Array.from(operationInput).map(cb => cb.value);

    // At least one operation is needed to make questions.
    if (operations.length === 0) {
        alert('Pick at least one operation.');
        return;
    }

    localStorage.setItem('difficulty', difficulty);
    localStorage.setItem('operation', JSON.stringify(operations));

    console.log("Saved difficulty as " + difficulty);
    console.log("Saved operations as " + operations);

    window.location.href = 'start-screen.HTML';
});

const savedDifficulty = localStorage.getItem('difficulty') || 'easy';
const savedOperation = JSON.parse(localStorage.getItem('operation')) || ['addition']

// "recommended" has no radio button, so this may find nothing.
const difficultyInput = document.querySelector(
    `input[name="difficulty"][value="${savedDifficulty}"]`
);
if (difficultyInput) {
    difficultyInput.checked = true;
}

savedOperation.forEach((item) => {
    const input = document.querySelector(
        `input[name="operation"][value="${item}"]`
    );
    if (input) {
        input.checked = true;
    }
});

const recommendedButton = document.getElementById('recommended-btn');

if (isGuest()) {
    recommendedButton.style.display = 'none';
} else {
    recommendedButton.addEventListener('click', () => {
        localStorage.setItem('difficulty', 'recommended');
        window.location.href = 'start-screen.HTML';
    });
}
