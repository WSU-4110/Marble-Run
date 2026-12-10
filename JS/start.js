import { requireLogin, logout, isGuest} from './auth.js';
import { getSettings, saveSettings } from './settings.js';
import { flushPendingRaces } from './raceResults.js';

import { applyMusicSettings } from './music.js';
import { db } from './supabase.js';

const REQUIRE_LOGIN = true;
const GAME_PAGE = 'racing-screen.html';

// Find every element this page uses once, up front, with a clear name for each.
const ui = {
    greeting: document.getElementById('greeting'),
    coinCount: document.getElementById('coin-count'),
    startButton: document.getElementById('start-btn'),
    progressButton: document.getElementById('progress-btn'),
    leaderboardButton: document.getElementById('leaderboard-btn'),
    logoutButton: document.getElementById('logout-btn'),

    settingsButton: document.getElementById('settings-btn'),
    settingsModal: document.getElementById('settings-modal'),
    settingsClose: document.getElementById('settings-close'),
    muteAll: document.getElementById('mute-all'),
    musicVolume: document.getElementById('music-volume'),
    musicValue: document.getElementById('music-value'),
    sfxVolume: document.getElementById('sfx-volume'),
    sfxValue: document.getElementById('sfx-value'),
    dailyRewardModal: document.getElementById('daily-reward-modal'),
    dailyRewardDay: document.getElementById('daily-reward-day'),
    dailyRewardAmount: document.getElementById('daily-reward-amount'),
    claimDailyReward: document.getElementById('claim-daily-reward'),
    dailyRewardMessage: document.getElementById('daily-reward-message'),
    closeDailyReward: document.getElementById('close-daily-reward'),
};

const settings = getSettings();

function showVolumeLabels() {
    ui.musicValue.textContent = settings.musicVolume + '%';
    ui.sfxValue.textContent = settings.sfxVolume + '%';
}

// Fill the controls with the saved values
ui.muteAll.checked = settings.muted;
ui.musicVolume.value = settings.musicVolume;
ui.sfxVolume.value = settings.sfxVolume;
showVolumeLabels();

// Save on every change
ui.muteAll.addEventListener('change', (e) => {
    settings.muted = e.target.checked;
    saveSettings(settings);
    applyMusicSettings();
});

ui.musicVolume.addEventListener('input', (e) => {
    settings.musicVolume = Number(e.target.value);
    showVolumeLabels();
    saveSettings(settings);
    applyMusicSettings();
});

ui.sfxVolume.addEventListener('input', (e) => {
    settings.sfxVolume = Number(e.target.value);
    showVolumeLabels();
    saveSettings(settings);
});

function openSettings() {
    ui.settingsModal.hidden = false;
    ui.settingsClose.focus();
}

function closeSettings() {
    ui.settingsModal.hidden = true;
    ui.settingsButton.focus();   // return focus to the button that opened it
}

ui.settingsButton.addEventListener('click', openSettings);
ui.settingsClose.addEventListener('click', closeSettings);

// Clicking the dark backdrop closes it
ui.settingsModal.addEventListener('click', (e) => {
    if (e.target === ui.settingsModal) closeSettings();
});

// Escape closes it
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !ui.settingsModal.hidden) closeSettings();
});


// ---- Start / log out ----
ui.startButton.addEventListener('click', () => {
    window.location.href = GAME_PAGE;
});

ui.progressButton.addEventListener('click', () => {
    window.location.href = 'progress-screen.html';
});

ui.leaderboardButton.addEventListener('click', () => {
    window.location.href = 'leaderboard-screen.html';
});

// Guests see "Log In" instead of "Log Out". The same logout() handles both:
// for a guest it just ends the guest session and goes to the login page.
if (isGuest()) {
    ui.logoutButton.textContent = 'Log In';
}
ui.logoutButton.addEventListener('click', logout);


// ---- Player info ----
if (REQUIRE_LOGIN) {
    const profile = await requireLogin(); // sends logged-out visitors to the login page
    if (profile) {
        flushPendingRaces();   // upload any race that couldn't be saved earlier
        ui.greeting.textContent = `Welcome, ${profile.display_name}!`;
        ui.coinCount.textContent = profile.coins ?? 0;
    }
}


// ---- Daily Login Rewards ----

function getTodayDate() {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Detroit'
    }).format(new Date());
}

async function checkDailyReward() {
    if (isGuest()) return;

    const profile = await requireLogin();
    if (!profile) return;

    const today = getTodayDate();

    const { data, error } = await db
        .from('daily_login_rewards')
        .select('last_claimed, reward_day')
        .eq('user_id', profile.id)
        .maybeSingle();

    if (error) {
        console.error('Could not check daily reward:', error.message);
        return;
    }

    let nextDay = 1;

    if (data) {
        if (data.last_claimed === today) return;

        const yesterday = new Date(`${today}T00:00:00.000Z`);
        yesterday.setUTCDate(yesterday.getUTCDate() - 1);
        const yesterdayDate = yesterday.toISOString().slice(0, 10);

        if (data.last_claimed === yesterdayDate) {
            nextDay = (data.reward_day % 7) + 1;
        }
    }

    ui.dailyRewardDay.textContent = `Day ${nextDay} Reward`;
    ui.dailyRewardAmount.textContent = '—';
    ui.dailyRewardModal.hidden = false;

    ui.claimDailyReward.addEventListener('click', async () => {
        ui.claimDailyReward.disabled = true;
        ui.dailyRewardMessage.textContent = 'Claiming reward...';

        let claimSucceeded = false;

        try {
            const { data: result, error: claimError } = await db
                .rpc('claim_daily_login_reward')
                .abortSignal(AbortSignal.timeout(10000));

            if (claimError) {
                throw claimError;
            }

            if (!result || !result.success) {
                throw new Error('Could not confirm your reward claim.');
            }

            ui.dailyRewardDay.textContent = `Day ${result.reward_day} Reward`;
            ui.dailyRewardAmount.textContent = result.reward;
            ui.coinCount.textContent = result.coins;
            ui.dailyRewardMessage.textContent =
                `You received ${result.reward} coins!`;

            ui.claimDailyReward.textContent = 'Claimed!';
            ui.claimDailyReward.hidden = true;

            claimSucceeded = true;

        } catch (error) {
            console.error('Daily reward claim failed:', error);
            ui.dailyRewardMessage.textContent =
                error.message || 'Something went wrong. Please try again.';

        } finally {
            if (!claimSucceeded) {
                ui.claimDailyReward.disabled = false;
            }

            ui.closeDailyReward.hidden = false;
        }
    });
}
ui.closeDailyReward.addEventListener('click', () => {
    ui.dailyRewardModal.hidden = true;
});
checkDailyReward();