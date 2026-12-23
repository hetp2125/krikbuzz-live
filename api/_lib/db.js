import { neon } from '@neondatabase/serverless';

export function getSql() {
  const connectionString =
    process.env.POSTGRES_PRISMA_URL ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL;

  if (!connectionString) {
    const error = new Error('Database connection is not configured');
    error.statusCode = 503;
    throw error;
  }

  return neon(connectionString);
}

export function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    const error = new Error('JWT_SECRET must be configured with at least 32 characters');
    error.statusCode = 503;
    throw error;
  }
  return secret;
}

export function sendError(res, error) {
  console.error('API request failed:', error?.message || 'Unknown error');
  const status = Number.isInteger(error?.statusCode) ? error.statusCode : 500;
  return res.status(status).json({
    error: status === 500 ? 'Internal server error' : error.message
  });
}

export function publicUser(user) {
  return {
    id: String(user.id),
    name: user.name,
    email: user.email,
    role: user.role
  };
}
