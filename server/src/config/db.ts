import { Pool, PoolClient } from 'pg';
import dotenv from 'dotenv';
import { resolve } from 'path';
import logger from './logger';

dotenv.config({ path: resolve(__dirname, '../../../.env') });
const pool = new Pool({
  user: process.env.DB_USER,
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  password: process.env.DB_PASSWORD,
  port: Number(process.env.DB_PORT),
});

// node-postgres requires an error listener on the pool -- without one, an
// error on an idle client (e.g. a dropped backend connection) is an
// unhandled 'error' event and can crash the process. This was previously
// unhandled entirely.
pool.on('error', (err) => {
  logger.error(
    { fn: 'pool', err },
    `Unexpected error on idle Postgres client: ${err.message}`
  );
});

// Requests waiting while every connection is busy mean the pool is the
// bottleneck. Silent otherwise.
setInterval(() => {
  if (pool.waitingCount === 0) return;
  const { totalCount, idleCount, waitingCount } = pool;
  logger.warn({ fn: 'pool', totalCount, idleCount, waitingCount }, `${waitingCount} request(s) waiting for a database connection`);
}, 10000).unref();

/**
 * Runs `work` in one transaction: committed when it returns, undone when it
 * throws. Every query of the transaction has to go through the client it gets.
 */
export const withTransaction = async <T>(work: (client: PoolClient) => Promise<T>): Promise<T> => {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    // A connection that cannot even roll back must not go back into the pool.
    await client.query('ROLLBACK').catch((err) => { broken = err; });
    throw error;
  } finally {
    client.release(broken);
  }
};

export default pool;
