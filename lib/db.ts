import { Pool } from "pg";

const cache = globalThis as typeof globalThis & { cinemaPool?: Pool };

// Missing configuration must not fall through to pg's local user/database defaults.
export function getPool() {
  if (process.env.CINEMA_FEEDBACK_ENABLED !== "1" || !process.env.DATABASE_URL) return null;
  return cache.cinemaPool ??= new Pool({
    connectionString: process.env.DATABASE_URL, max: 3,
    connectionTimeoutMillis: 2500, statement_timeout: 3000, query_timeout: 3500,
  });
}
