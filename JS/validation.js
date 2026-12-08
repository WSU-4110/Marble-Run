// Shared rules for passwords and player names (issue #18, NFR-03 Security/Privacy).
// Each check returns an error message, or '' when the value is OK.
// Supabase Auth should use the same minimum length (Auth -> Providers -> Email).

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72; // Supabase/bcrypt ignores anything past 72 bytes
export const NAME_MIN = 3;
export const NAME_MAX = 20;

// Passwords that appear at the top of every leaked-password list.
const COMMON_PASSWORDS = new Set([
    'password', 'password1', 'password123', '12345678', '123456789',
    '1234567890', 'qwerty123', 'qwertyuiop', 'iloveyou', 'abc12345',
    'letmein1', 'welcome1', 'admin123', 'football1', 'baseball1',
    'marblerun', 'marble123', 'mathrace1',
]);

// Names a player shouldn't be able to take, so nobody can pose as staff.
const RESERVED_NAMES = ['admin', 'administrator', 'moderator', 'mod', 'staff',
    'support', 'system', 'guest', 'official'];

export function checkPassword(password, { email = '', name = '' } = {}) {
    if (password.length < PASSWORD_MIN) {
        return `Password must be at least ${PASSWORD_MIN} characters.`;
    }
    if (new TextEncoder().encode(password).length > PASSWORD_MAX) {
        return `Password must be at most ${PASSWORD_MAX} characters.`;
    }
    if (!/[a-z]/i.test(password) || !/\d/.test(password)) {
        return 'Password must include at least one letter and one number.';
    }
    if (/^(.)\1+$/.test(password)) {
        return 'Password cannot be one character repeated.';
    }

    const lower = password.toLowerCase();
    if (COMMON_PASSWORDS.has(lower)) {
        return 'That password is too common. Pick something harder to guess.';
    }

    // Don't let the password contain the email name or the player name.
    const emailName = email.split('@')[0].toLowerCase();
    if (emailName.length >= 3 && lower.includes(emailName)) {
        return 'Password cannot contain your email address.';
    }
    const playerName = name.toLowerCase().replace(/[\s_-]/g, '');
    if (playerName.length >= 3 && lower.includes(playerName)) {
        return 'Password cannot contain your player name.';
    }
    return '';
}

export function checkPlayerName(name) {
    if (name.length < NAME_MIN || name.length > NAME_MAX) {
        return `Player name must be ${NAME_MIN}-${NAME_MAX} characters.`;
    }
    if (!/^[A-Za-z0-9 _-]+$/.test(name)) {
        return 'Player name can only use letters, numbers, spaces, _ and -.';
    }
    if (!/[A-Za-z]/.test(name)) {
        return 'Player name must include at least one letter.';
    }
    if (/\s{2,}/.test(name)) {
        return 'Player name cannot have double spaces.';
    }

    // Privacy: names are public on the leaderboard, so block ones that look
    // like an email address or a phone number.
    if (/\d{7,}/.test(name.replace(/[\s_-]/g, ''))) {
        return 'Player name cannot contain a phone number or long number.';
    }

    const squashed = name.toLowerCase().replace(/[\s_-]/g, '');
    if (RESERVED_NAMES.some(word => squashed === word || squashed.startsWith(word + 'team'))) {
        return 'That player name is reserved. Pick another.';
    }
    return '';
}

// Trim the ends and collapse inner whitespace before checking or saving.
export function cleanPlayerName(name) {
    return name.trim().replace(/\s+/g, ' ');
}
