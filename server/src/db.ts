import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

let pool: Pool;

// A wrapper object to mimic the sqlite DB API used in index.ts
const dbWrapper = {
  async run(sql: string, params: any[] = []) {
    const pgSql = translateQuery(sql);
    const res = await pool.query(pgSql, params);
    return { lastID: null, changes: res.rowCount };
  },
  async get(sql: string, params: any[] = []) {
    const pgSql = translateQuery(sql);
    const res = await pool.query(pgSql, params);
    return res.rows[0] || null;
  },
  async all(sql: string, params: any[] = []) {
    const pgSql = translateQuery(sql);
    const res = await pool.query(pgSql, params);
    return res.rows;
  },
  async exec(sql: string) {
    await pool.query(sql);
  }
};

function translateQuery(sql: string): string {
  let index = 1;
  return sql.replace(/\?/g, () => `$${index++}`);
}

export async function initDb() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is missing!");
  }

  pool = new Pool({
    connectionString,
    ssl: {
      rejectUnauthorized: false
    }
  });

  // Test connection
  await pool.query('SELECT 1');

  // Create tables in PostgreSQL syntax
  await dbWrapper.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      role TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS records (
      id SERIAL PRIMARY KEY,
      patientId TEXT NOT NULL,
      date TEXT NOT NULL,
      painLevel INTEGER NOT NULL,
      pills TEXT NOT NULL,
      methods TEXT,
      triggers TEXT,
      FOREIGN KEY(patientId) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS pills (
      id SERIAL PRIMARY KEY,
      patientId TEXT NOT NULL,
      name TEXT NOT NULL,
      dosage TEXT,
      alarmTime TEXT,
      notificationId TEXT,
      FOREIGN KEY(patientId) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS share_history (
      id SERIAL PRIMARY KEY,
      patientId TEXT NOT NULL,
      doctorEmail TEXT NOT NULL,
      sentAt TEXT NOT NULL,
      recordCount INTEGER NOT NULL,
      FOREIGN KEY(patientId) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS doctor_patients (
      doctorId TEXT NOT NULL,
      patientId TEXT NOT NULL,
      addedAt TEXT NOT NULL,
      PRIMARY KEY(doctorId, patientId),
      FOREIGN KEY(doctorId) REFERENCES users(id),
      FOREIGN KEY(patientId) REFERENCES users(id)
    );

    CREATE INDEX IF NOT EXISTS idx_records_patient_date ON records(patientId, date);
    CREATE INDEX IF NOT EXISTS idx_pills_patient ON pills(patientId);
    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
  `);

  try {
    await pool.query('ALTER TABLE records ADD COLUMN IF NOT EXISTS triggers TEXT;');
    console.log('[PainTrace DB] Migration successful: records.triggers column verified.');
  } catch (error) {
    console.error('[PainTrace DB] Migration error: Failed to verify records.triggers column:', error);
  }

  return dbWrapper;
}

export function getDb() {
  if (!pool) throw new Error("Database not initialized");
  return dbWrapper;
}
