'use strict';

const env = process.env;

const config = {
  port: Number(env.PORT || 5000),
  db: {
    host: env.DB_HOST || 'localhost',
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USER || 'clinicflow',
    password: env.DB_PASSWORD || '',
    database: env.DB_NAME || 'clinicflow',
    // MySQL 8 caching_sha2_password without TLS needs the server's RSA key.
    // Safe here because the DB is only reachable on the private container network.
    allowPublicKeyRetrieval: (env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL || 'true') === 'true',
  },
  jwtSecret: env.JWT_SECRET || '',
  jwtExpiresIn: env.JWT_EXPIRES_IN || '8h',
  bookingWindowDays: Number(env.BOOKING_WINDOW_DAYS || 30),
  cancelCutoffMinutes: Number(env.CANCEL_CUTOFF_MINUTES || 60),
  seedDemo: (env.SEED_DEMO || 'true') === 'true',
  demo: {
    adminPassword: env.DEMO_ADMIN_PASSWORD || 'Admin@12345',
    doctorPassword: env.DEMO_DOCTOR_PASSWORD || 'Doctor@12345',
    patientPassword: env.DEMO_PATIENT_PASSWORD || 'Patient@12345',
  },
};

if (!config.jwtSecret) {
  if (env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set in production');
  }
  config.jwtSecret = 'dev-only-insecure-secret';
}

module.exports = config;
