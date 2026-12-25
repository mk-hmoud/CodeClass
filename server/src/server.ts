import 'dotenv/config';
import app from './app';
import { startFinalizer } from './services/grading/Finalizer';

import logger from './config/logger';
import { getJwtSecret } from './config/jwt';
import pool from './config/db';
import { runMigrations } from './config/migrate';

// Fail at boot, not at the first login, when the token secret is missing.
try {
  getJwtSecret();
} catch (err) {
  logger.fatal({ fn: 'startup' }, (err as Error).message);
  process.exit(1);
}

const port = process.env.PORT || 5000;

// Bring the schema up to date before taking any traffic.
runMigrations(pool)
  .then(() => {
    app.listen(port, () => {
      logger.info(`Server running at http://localhost:${port}!`);
    });
    startFinalizer();
  })
  .catch((err) => {
    logger.fatal({ fn: 'startup', error: (err as Error).message }, `Database migration failed, not starting: ${(err as Error).message}`);
    process.exit(1);
  });
