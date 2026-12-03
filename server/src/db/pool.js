import pg from 'pg';
import { env } from '../config/env.js';

const { Pool } = pg;

let pool = null;

export function getPool() {
  if (!pool) {
    if (!env.databaseUrl) {
      throw new Error('DATABASE_URL is not configured in environment variables.');
    }

    pool = new Pool({
      connectionString: env.databaseUrl,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      ssl: env.databaseSsl ? { rejectUnauthorized: false } : false,
    });

    pool.on('error', (err) => {
      console.error('[PostgreSQL] Unexpected pool error:', err.message);
    });
  }

  return pool;
}

export async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
