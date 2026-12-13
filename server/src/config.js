const isProduction = process.env.NODE_ENV === 'production';

function sessionSecret() {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 32) return s;
  if (isProduction) {
    throw new Error('SESSION_SECRET must be set to a random string of at least 32 characters in production');
  }
  return 'development-only-insecure-session-secret-change-me';
}

export const config = {
  isProduction,
  port: Number(process.env.PORT) || 3001,
  databaseUrl: process.env.DATABASE_URL,
  get sessionSecret() { return sessionSecret(); },
  sessionHours: 12,
  cookieName: 'tally_session',
};
