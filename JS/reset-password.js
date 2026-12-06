import { db } from './supabase.js';
import { checkPassword } from './validation.js';

const LOGIN_PAGE = 'index.html';
if (!window.location.hash.includes('type=recovery')) {
    window.location.replace(LOGIN_PAGE);
}

const msg = document.getElementById('reset-msg');

document.getElementById('reset-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const password = document.getElementById('new-password').value;
    const confirm = document.getElementById('confirm-password').value;

    const { data: { user } } = await db.auth.getUser();
    const problem = checkPassword(password, {
        email: user?.email ?? '',
        name: user?.user_metadata?.display_name ?? '',
    });
    if (problem) {
        msg.textContent = problem;
        return;
    }
    if (password !== confirm) {
        msg.textContent = 'Passwords do not match.';
        return;
    }

    const { error } = await db.auth.updateUser({ password });
    if (error) {
        msg.textContent = 'Error: ' + error.message;
        return;
    }

    await db.auth.signOut();
    msg.textContent = 'Password changed! Please log in with your new password.';
    setTimeout(() => { window.location.href = LOGIN_PAGE; }, 1500);
});