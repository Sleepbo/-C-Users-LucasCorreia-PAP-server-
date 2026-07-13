import { initDb, getDb } from './src/db';

async function deleteUsers() {
  await initDb();
  const db = getDb();
  
  console.log('--- Deleting users LUCAS1 and CARLOS1 ---');
  
  // First, we might need to delete related records to avoid foreign key constraints
  // although SQLite usually allows it unless PRAGMA foreign_keys = ON is set.
  // In this schema, records and pills reference users.id.
  
  await db.run('DELETE FROM records WHERE patientId IN (?, ?)', ['LUCAS1', 'CARLOS1']);
  await db.run('DELETE FROM pills WHERE patientId IN (?, ?)', ['LUCAS1', 'CARLOS1']);
  const result = await db.run('DELETE FROM users WHERE id IN (?, ?)', ['LUCAS1', 'CARLOS1']);
  
  console.log(`Successfully deleted ${result.changes} user(s).`);
  process.exit(0);
}

deleteUsers().catch(err => {
  console.error(err);
  process.exit(1);
});
