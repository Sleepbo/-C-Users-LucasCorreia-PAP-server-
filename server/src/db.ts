import sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import path from 'path';

let db: Database;

export async function initDb() {
  db = await open({
    filename: path.join(__dirname, '../database.sqlite'),
    driver: sqlite3.Database
  });

  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL COLLATE NOCASE,
      password TEXT NOT NULL,
      role TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patientId TEXT NOT NULL,
      date TEXT NOT NULL,
      painLevel INTEGER NOT NULL,
      pills TEXT NOT NULL, -- JSON string
      methods TEXT,
      FOREIGN KEY(patientId) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS pills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patientId TEXT NOT NULL,
      name TEXT NOT NULL,
      dosage TEXT,
      alarmTime TEXT,
      notificationId TEXT,
      FOREIGN KEY(patientId) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS share_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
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

  return db;
}

export function getDb() {
  if (!db) throw new Error("Database not initialized");
  return db;
}
