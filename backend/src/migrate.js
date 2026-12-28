'use strict';
const bcrypt = require('bcryptjs');
const db = require('./db');
const config = require('./config');

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(190) NOT NULL UNIQUE,
    phone VARCHAR(30) NULL,
    password_hash VARCHAR(100) NOT NULL,
    role ENUM('patient','doctor','admin') NOT NULL DEFAULT 'patient',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS doctors (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL UNIQUE,
    specialty VARCHAR(60) NOT NULL,
    bio VARCHAR(500) NULL,
    room VARCHAR(20) NULL,
    slot_minutes SMALLINT NOT NULL DEFAULT 20,
    fee INT NOT NULL DEFAULT 0,
    active TINYINT(1) NOT NULL DEFAULT 1,
    CONSTRAINT fk_doctor_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_specialty (specialty)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS doctor_hours (
    id INT AUTO_INCREMENT PRIMARY KEY,
    doctor_id INT NOT NULL,
    weekday TINYINT NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    CONSTRAINT fk_hours_doctor FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE,
    INDEX idx_hours_doctor (doctor_id, weekday)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  // active_slot is NULL for cancelled visits, so the UNIQUE key only blocks
  // two *live* appointments for the same doctor at the same time.
  `CREATE TABLE IF NOT EXISTS appointments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    patient_id INT NOT NULL,
    doctor_id INT NOT NULL,
    start_at DATETIME NOT NULL,
    end_at DATETIME NOT NULL,
    reason VARCHAR(300) NULL,
    status ENUM('booked','cancelled','completed','no_show') NOT NULL DEFAULT 'booked',
    doctor_notes VARCHAR(1000) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    active_slot DATETIME GENERATED ALWAYS AS (IF(status = 'cancelled', NULL, start_at)) STORED,
    CONSTRAINT fk_appt_patient FOREIGN KEY (patient_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_appt_doctor FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE,
    UNIQUE KEY uq_doctor_active_slot (doctor_id, active_slot),
    INDEX idx_appt_patient (patient_id, start_at),
    INDEX idx_appt_doctor_day (doctor_id, start_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];

// Demo clinic so the app is usable the moment it starts.
const DEMO_DOCTORS = [
  {
    name: 'Dr. Ayesha Khan', email: 'ayesha.khan@clinicflow.local', specialty: 'General Physician',
    room: 'A-101', slot: 15, fee: 1500, bio: 'Family medicine, fever, flu, blood pressure and diabetes follow-ups.',
    hours: [[1, '09:00', '13:00'], [2, '09:00', '13:00'], [3, '09:00', '13:00'], [4, '09:00', '13:00'], [5, '09:00', '12:00'], [6, '10:00', '13:00']],
  },
  {
    name: 'Dr. Bilal Ahmed', email: 'bilal.ahmed@clinicflow.local', specialty: 'Pediatrics',
    room: 'B-204', slot: 20, fee: 2000, bio: 'Child health, vaccinations and growth check-ups.',
    hours: [[1, '14:00', '18:00'], [3, '14:00', '18:00'], [5, '14:00', '18:00'], [6, '09:00', '13:00']],
  },
  {
    name: 'Dr. Sara Malik', email: 'sara.malik@clinicflow.local', specialty: 'Dermatology',
    room: 'C-310', slot: 30, fee: 2500, bio: 'Acne, eczema, allergies and skin infections.',
    hours: [[2, '11:00', '16:00'], [4, '11:00', '16:00'], [6, '11:00', '14:00']],
  },
  {
    name: 'Dr. Usman Raza', email: 'usman.raza@clinicflow.local', specialty: 'Cardiology',
    room: 'D-402', slot: 30, fee: 3500, bio: 'Chest pain, ECG review, hypertension and heart-health plans.',
    hours: [[1, '10:00', '14:00'], [2, '10:00', '14:00'], [4, '15:00', '19:00']],
  },
  {
    name: 'Dr. Hina Shah', email: 'hina.shah@clinicflow.local', specialty: 'Dentistry',
    room: 'E-105', slot: 30, fee: 2000, bio: 'Check-ups, cleaning, fillings and tooth pain.',
    hours: [[1, '09:00', '17:00'], [3, '09:00', '17:00'], [5, '09:00', '17:00']],
  },
];

async function createUser({ name, email, phone = null, password, role }) {
  const hash = await bcrypt.hash(password, 10);
  const res = await db.query(
    'INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)',
    [name, email, phone, hash, role],
  );
  return res.insertId;
}

async function createDoctor({ userId, specialty, bio, room, slotMinutes, fee, hours }) {
  const res = await db.query(
    'INSERT INTO doctors (user_id, specialty, bio, room, slot_minutes, fee) VALUES (?, ?, ?, ?, ?, ?)',
    [userId, specialty, bio || null, room || null, slotMinutes, fee || 0],
  );
  for (const h of hours) {
    await db.query(
      'INSERT INTO doctor_hours (doctor_id, weekday, start_time, end_time) VALUES (?, ?, ?, ?)',
      [res.insertId, h.weekday, h.start_time, h.end_time],
    );
  }
  return res.insertId;
}

async function seedDemo(log) {
  const [{ count }] = await db.query('SELECT COUNT(*) AS count FROM users');
  if (Number(count) > 0) return;
  log.info('seeding demo clinic data');
  await createUser({ name: 'Clinic Admin', email: 'admin@clinicflow.local', password: config.demo.adminPassword, role: 'admin' });
  await createUser({ name: 'Demo Patient', email: 'patient@clinicflow.local', phone: '+92 300 1234567', password: config.demo.patientPassword, role: 'patient' });
  for (const d of DEMO_DOCTORS) {
    const userId = await createUser({ name: d.name, email: d.email, password: config.demo.doctorPassword, role: 'doctor' });
    await createDoctor({
      userId, specialty: d.specialty, bio: d.bio, room: d.room, slotMinutes: d.slot, fee: d.fee,
      hours: d.hours.map(([weekday, s, e]) => ({ weekday, start_time: `${s}:00`, end_time: `${e}:00` })),
    });
  }
}

async function migrate(log = console) {
  for (const stmt of SCHEMA) {
    await db.query(stmt);
  }
  if (config.seedDemo) await seedDemo(log);
}

module.exports = { migrate, createUser, createDoctor };
