// Command-line helper to reset the password (e.g. if you forget it),
// or create the account if none exists yet.
//   npm run set-password
const readline = require('node:readline/promises');
const config = require('../src/config');
const { openDb } = require('../src/db');
const { createAuth, validateCredentials } = require('../src/auth');

async function main() {
  const db = openDb(config.DB_PATH);
  const auth = createAuth(db);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const existing = db.prepare('SELECT id, username FROM users LIMIT 1').get();
    let username;
    if (existing) {
      console.log(`Resetting the password for "${existing.username}".`);
      username = existing.username;
    } else {
      username = (await rl.question('No account yet. Choose a username: ')).trim();
    }
    const password = await rl.question('New password (min 8 characters, will be visible as you type): ');
    const problem = validateCredentials(username, password);
    if (problem) { console.error(problem); process.exitCode = 1; return; }
    if (existing) {
      auth.setPassword(existing.id, password);
      db.prepare('DELETE FROM sessions').run(); // log out all devices
      console.log('Password changed. All devices have been logged out.');
    } else {
      auth.createUser(username, password);
      console.log('Account created. You can now log in.');
    }
  } finally {
    rl.close();
    db.close();
  }
}

main().catch((err) => { console.error(err.message); process.exit(1); });
