import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(__dirname, '../.env') });

const env = process.env.NODE_ENV || 'development';
const devOrigins = [3000, 3001, 3002, 3003, 3004]
  .flatMap((p) => [`http://localhost:${p}`, `http://127.0.0.1:${p}`])
  .join(',');

export const config = {
  env,
  isProduction: env === 'production',
  port: Number(process.env.PORT || 5000),
  sessionTtlMs: Number(process.env.SESSION_TTL_MINUTES || 30) * 60_000,
  allowedOrigins: (process.env.ALLOWED_ORIGINS || devOrigins).split(',').map((s) => s.trim()),
  cookieDomain: process.env.COOKIE_DOMAIN || undefined,
  dataFile: process.env.DATA_FILE || path.join(__dirname, '../data/db.json'),
  /** Demo accounts have public passwords, so production must ask for them explicitly. */
  seedDemo: process.env.SEED_DEMO ? process.env.SEED_DEMO === 'true' : env !== 'production',
  adminEmail: process.env.ADMIN_EMAIL || '',
  adminPassword: process.env.ADMIN_PASSWORD || '',
  /** Sign-in attempts allowed per IP per minute. */
  loginRateLimit: Number(process.env.LOGIN_RATE_LIMIT || 30),
  maxFailedLogins: 5,
  lockoutMs: 15 * 60_000,
};
