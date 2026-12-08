import crypto from 'node:crypto';
import readline from 'node:readline';

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derivedKey}`;
}

const argPassword = process.argv[2];

if (argPassword) {
  console.log('\nADMIN_PASSWORD_HASH=' + hashPassword(argPassword));
  console.log('ADMIN_SESSION_SECRET=' + crypto.randomBytes(32).toString('hex') + '\n');
  process.exit(0);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.question('Enter admin password to hash: ', (answer) => {
  rl.close();
  const trimmed = answer.trim();
  if (trimmed.length < 8) {
    console.error('Please use a password with at least 8 characters.');
    process.exit(1);
  }
  console.log('\nAdd these to .env.local (for vercel dev) and Vercel Environment Variables:\n');
  console.log('ADMIN_PASSWORD_HASH=' + hashPassword(trimmed));
  console.log('ADMIN_SESSION_SECRET=' + crypto.randomBytes(32).toString('hex'));
  console.log('');
});
