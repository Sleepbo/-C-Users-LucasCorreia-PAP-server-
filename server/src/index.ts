import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { initDb, getDb } from './db';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;
const SALT_ROUNDS = 10;
const JWT_SECRET = process.env.JWT_SECRET || 'fallback-secret';
const DOCTOR_CODE = process.env.DOCTOR_CODE || 'DOC2024';

app.use(cors());
app.use(express.json());

// Extend Express Request type to include user
interface AuthRequest extends Request {
  user?: any;
}

// Middleware to authenticate JWT
const authenticateToken = (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.sendStatus(401);

  jwt.verify(token, JWT_SECRET, (err: any, user: any) => {
    if (err) return res.sendStatus(403);
    req.user = user;
    next();
  });
};

// Helper to generate a unique ID
function generateId() {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

// Routes
app.get('/', (req: Request, res: Response) => {
  res.send('PainTrace API is active');
});
app.post('/api/signup', async (req: Request, res: Response) => {
  const { name, email, password, role, accessCode } = req.body;

  if (!name || !email || !password || !role) {
    return res.status(400).json({ error: 'Faltam campos obrigatórios' });
  }

  const db = getDb();
  const id = generateId();

  if (role === 'doctor' && accessCode !== DOCTOR_CODE) {
    return res.status(403).json({ error: 'Código de acesso de médico inválido' });
  }

  try {
    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
    await db.run(
      'INSERT INTO users (id, name, email, password, role) VALUES (?, ?, ?, ?, ?)',
      [id, name, email, hashedPassword, role]
    );
    
    const token = jwt.sign({ id, role }, JWT_SECRET, { expiresIn: '24h' });
    res.status(201).json({ token, user: { id, name, email, role } });
  } catch (error: any) {
    res.status(400).json({ error: 'User already exists or invalid data' });
  }
});

app.post('/api/login', async (req: Request, res: Response) => {
  const { email, password } = req.body;
  const db = getDb();

  const user = await db.get('SELECT * FROM users WHERE LOWER(email) = LOWER(?)', [email]);

  if (user && await bcrypt.compare(password, user.password)) {
    const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '24h' });
    res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
  } else {
    res.status(401).json({ error: 'Invalid credentials' });
  }
});

// Records API
app.post('/api/records', authenticateToken, async (req: AuthRequest, res: Response) => {
  const { patientId, date, painLevel, pills, methods, triggers } = req.body;
  const db = getDb();

  // Ensure user only saves their own records (unless it's a doctor, but here patientId should match)
  if (req.user.id !== patientId && req.user.role !== 'doctor') {
    return res.status(403).json({ error: 'Unauthorized' });
  }

  try {
    await db.run(
      'INSERT INTO records (patientId, date, painLevel, pills, methods, triggers) VALUES (?, ?, ?, ?, ?, ?)',
      [patientId, date, painLevel, JSON.stringify(pills), methods, JSON.stringify(triggers || [])]
    );
    res.status(201).json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save record' });
  }
});

app.get('/api/records/:patientId', authenticateToken, async (req: AuthRequest, res: Response) => {
  const { patientId } = req.params;
  const db = getDb();

  if (req.user.id !== patientId && req.user.role !== 'doctor') {
    return res.status(403).json({ error: 'Unauthorized' });
  }

  const records = await db.all('SELECT * FROM records WHERE patientId = ? ORDER BY date DESC', [patientId]);
  res.json(records.map(r => ({ 
    ...r, 
    pills: JSON.parse(r.pills),
    triggers: r.triggers ? JSON.parse(r.triggers) : []
  })));
});

// Pills API
app.post('/api/pills', authenticateToken, async (req: AuthRequest, res: Response) => {
  const { patientId, name, dosage, alarmTime, notificationId } = req.body;
  const db = getDb();

  if (req.user.id !== patientId) {
    return res.status(403).json({ error: 'Unauthorized' });
  }

  try {
    await db.run(
      'INSERT INTO pills (patientId, name, dosage, alarmTime, notificationId) VALUES (?, ?, ?, ?, ?)',
      [patientId, name, dosage, alarmTime, notificationId]
    );
    res.status(201).json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save pill' });
  }
});

app.get('/api/pills/:patientId', authenticateToken, async (req: AuthRequest, res: Response) => {
  const { patientId } = req.params;
  const db = getDb();

  if (req.user.id !== patientId && req.user.role !== 'doctor') {
    return res.status(403).json({ error: 'Unauthorized' });
  }

  const pills = await db.all('SELECT * FROM pills WHERE patientId = ?', [patientId]);
  res.json(pills);
});

// Doctor View: Get all shared records for a patient
app.get('/api/doctor/patient-stats/:patientId', authenticateToken, async (req: AuthRequest, res: Response) => {
  const { patientId } = req.params;
  const timeframe = parseInt(req.query.timeframe as string) || 7;
  const db = getDb();

  if (req.user.role !== 'doctor') {
    return res.status(403).json({ error: 'Only doctors can access this' });
  }

  try {
    const user = await db.get('SELECT name FROM users WHERE id = ?', [patientId]);
    const records = await db.all(
      'SELECT date, painLevel, methods FROM records WHERE patientId = ? ORDER BY date DESC LIMIT ?',
      [patientId, timeframe]
    );
    
    // Sort ascending for chronological chart rendering
    records.reverse();
    
    res.json({
      patientName: user?.name || 'Paciente Desconhecido',
      stats: records
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch patient data' });
  }
});

// Share History API
app.post('/api/share-history', authenticateToken, async (req: AuthRequest, res: Response) => {
  const { patientId, doctorEmail, recordCount } = req.body;
  const db = getDb();

  if (req.user.id !== patientId) {
    return res.status(403).json({ error: 'Unauthorized' });
  }

  try {
    const sentAt = new Date().toISOString();
    await db.run(
      'INSERT INTO share_history (patientId, doctorEmail, sentAt, recordCount) VALUES (?, ?, ?, ?)',
      [patientId, doctorEmail, sentAt, recordCount]
    );
    res.status(201).json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save share history' });
  }
});

app.get('/api/share-history/:patientId', authenticateToken, async (req: AuthRequest, res: Response) => {
  const { patientId } = req.params;
  const db = getDb();

  if (req.user.id !== patientId) {
    return res.status(403).json({ error: 'Unauthorized' });
  }

  const history = await db.all('SELECT * FROM share_history WHERE patientId = ? ORDER BY sentAt DESC', [patientId]);
  res.json(history);
});

// Doctor-Patient Relationships
app.post('/api/doctor/add-patient', authenticateToken, async (req: AuthRequest, res: Response) => {
  const { patientId } = req.body;
  const doctorId = req.user.id;
  const db = getDb();

  if (req.user.role !== 'doctor') {
    return res.status(403).json({ error: 'Only doctors can add patients' });
  }

  try {
    // Verificar se o paciente existe
    const patient = await db.get('SELECT id FROM users WHERE id = ? AND role = "patient"', [patientId]);
    if (!patient) {
      return res.status(404).json({ error: 'Paciente não encontrado' });
    }

    await db.run(
      'INSERT OR IGNORE INTO doctor_patients (doctorId, patientId, addedAt) VALUES (?, ?, ?)',
      [doctorId, patientId, new Date().toISOString()]
    );
    res.status(201).json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to add patient' });
  }
});

app.get('/api/doctor/my-patients', authenticateToken, async (req: AuthRequest, res: Response) => {
  const doctorId = req.user.id;
  const db = getDb();

  if (req.user.role !== 'doctor') {
    return res.status(403).json({ error: 'Unauthorized' });
  }

  try {
    const patients = await db.all(`
      SELECT u.id, u.name, u.email 
      FROM users u
      JOIN doctor_patients dp ON u.id = dp.patientId
      WHERE dp.doctorId = ?
      ORDER BY dp.addedAt DESC
    `, [doctorId]);
    res.json(patients);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch patients' });
  }
});

initDb().then(() => {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
});
