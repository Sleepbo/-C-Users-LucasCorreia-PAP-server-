import { initDb, getDb } from './src/db';

async function checkUsers() {
  await initDb();
  const db = getDb();
  const users = await db.all('SELECT id, name, email, role FROM users');
  console.log('--- Registered Users ---');
  console.table(users);
  process.exit(0);
}

checkUsers().catch(err => {
  console.error(err);
  process.exit(1);
});
