# 1. What you need

| Tool | Why | Check it with |
|---|---|---|
| Git | to clone the repository | `git --version` |
| Node.js 20 or newer (CI uses 22) | to install and run the tests | `node --version` |
| A modern browser with WebGL (Chrome, Edge, Firefox) | the race is drawn in 3D with three.js | open the game |
| An internet connection | Supabase (accounts, coins, leaderboard), three.js, Chart.js and the fonts load from the web | — |

You do not need a Supabase account or any secret keys. `JS/supabase.js` holds only the public (anon) key; what each player may read or change is enforced by the database itself, not by that key.

# 2. Get the code
through the terminal 

git clone https://github.com/WSU-4110/Marble-Run.git
cd Marble-Run

# 3. Install and run the tests

npm ci
npm test

You should see:
 Test Files  4 passed (4)
      Tests  45 passed (45)

# 4. Run the game

The game is plain HTML, CSS and JavaScript modules, so it has no build step. It must be served by a web server: double-clicking `index.html` opens it as `file://`, and the browser blocks the JavaScript modules.

*VS Code: install the *Live Server* extension, right-click `index.html`, and choose *Open with Live Server*.

Then create an account on the login page, or choose Play as Guest. Guests can race, but their results, coins and leaderboard times are not saved.

# 5. Where things are

| Folder or file | What it holds |
| `index.html` | the login page, where the game starts |
| `*-screen.HTML`, `*.html` | the other pages: start, difficulty, racing, shop, leaderboard, progress, results |
| `JS/` | the game code; `game.js` runs the race, `race3d.js` draws it, `questionTimer.js`, `bot.js`, and the `*Strategies.js` files hold the main classes |
| `JS/*.test.js`, `tests/` | the unit tests (Vitest) |
| `CSS/` | one stylesheet per page, plus `base.css` |
| `images/`, `audio/` | marbles, landscapes, tracks, UI screenshots, music and sound effects |
| `UML/` | the class diagrams |
| `.github/workflows/ci.yml` | continuous integration |


# 6. If something goes wrong

| Problem | Fix |
| The page is blank, and the console says the module was blocked (CORS) | You opened the file directly. Serve it as in step 4. |
| `npm` will not run in PowerShell ("running scripts is disabled") | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, or use `npm.cmd` instead of `npm`. |
| `vitest: Permission denied`, or a missing native binding | A `node_modules` folder from another operating system is in the way. Delete `node_modules` and run `npm ci` again. |
| Login works but nothing saves | Check your internet connection: every save goes to Supabase. |
| The race does not appear | Your browser or graphics driver has WebGL turned off. Try another browser. |
