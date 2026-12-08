import { db, isConfigured } from './supabase.js';
import { getProfile, START_PAGE } from './auth.js';
import { startGuestSession } from './auth.js';
import { checkPassword, checkPlayerName, cleanPlayerName } from './validation.js';

//helper function to get an element by id
const searchId = (id) => document.getElementById(id);
let mode = 'SI'; // 'SI' = log in, 'SU' = create account

function say(text, kind = '') {
    searchId('msg').textContent = text;
    searchId('msg').className = 'msg ' + kind;
}

function setMode(next) {
    mode = next;
    searchId('tab-in').setAttribute('aria-selected', next === 'SI');
    searchId('tab-up').setAttribute('aria-selected', next === 'SU');
    searchId('signup-fields').classList.toggle('hidden', next === 'SI');
    searchId('password-hint').classList.toggle('hidden', next === 'SI');
    searchId('password').autocomplete = next === 'SI' ? 'current-password' : 'new-password';
    searchId('submit').textContent = next === 'SI' ? 'Log in' : 'Create account';
    
    // Hide the guest button when creating an account
    searchId('guest-btn').classList.toggle('hidden', next === 'SU');
    
    //changes the text of the submit button based on the mode
    say('');
}

// Send the user to the game page
async function goHome() {
    const profile = await getProfile();
    if (profile) window.location.replace(START_PAGE);
    else say('Could not load your profile.', 'error');
}

searchId('tab-in').addEventListener('click', () => setMode('SI'));
searchId('tab-up').addEventListener('click', () => setMode('SU'));

// Runs when the form is submitted
searchId('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();

    const email = searchId('email').value.trim();
    const password = searchId('password').value;
    if (!email || !password) {
        return say('Enter your email and password.', 'error');
    }

    // New accounts must meet the name and password rules. Logging in skips
    // them so older accounts with shorter passwords can still sign in.
    let display_name = '';
    if (mode === 'SU') {
        display_name = cleanPlayerName(searchId('name').value);
        const problem = checkPlayerName(display_name)
            || checkPassword(password, { email, name: display_name });
        if (problem) return say(problem, 'error');
    }

    searchId('submit').disabled = true;
    try {
        if (mode === 'SI') {

            const { error } = await db.auth.signInWithPassword({ email, password });
            if (error) throw error;
            await goHome();
        } else {

            // Create a new user and store the display name in the user metadata
            const { data, error } = await db.auth.signUp({
                email,
                password,
                options: { data: { display_name } },
            });
            if (error) throw error;

            if (data.session) {
                await goHome();
            } else {
                // user must click email link before trying to login
                setMode('SI');
                say('Account created. Check your email to confirm it, then log in.', 'ok');
            }
        }
    } catch (err) {
        say(err.message, 'error');
    } finally {
        searchId('submit').disabled = false;
    }
});

//checks for existing session and redirects to the starting page if the user is already logged in
// Hide the login page until we know whether the user is already logged in
async function checkExistingSession() {
    try {
        if (isConfigured) {
            const profile = await getProfile();
            if (profile) {
                window.location.replace(START_PAGE);
                return; // stay hidden while the browser redirects
            }
        }
    } catch (err) {
        console.error(err);
    }
    document.body.classList.remove('checking');
}
document.getElementById('guest-btn').addEventListener('click', () => {
    startGuestSession();
    window.location.href = START_PAGE;
});

checkExistingSession();