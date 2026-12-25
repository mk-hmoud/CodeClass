import { createClient } from 'redis';
import logger from './logger';

const REDIS_URL = `redis://${process.env.REDIS_HOST}:${process.env.REDIS_PORT}`;
const redisClient = createClient({
    url: REDIS_URL
});

redisClient.on('error', (err) => logger.error({ fn: 'redis', err }, `Redis error: ${err.message}`));
redisClient.on('ready', () => logger.info({ fn: 'redis' }, 'Redis ready'));
redisClient.on('reconnecting', () => logger.warn({ fn: 'redis' }, 'Reconnecting to Redis'));

// The client keeps retrying by itself; routes check isReady before using it.
redisClient.connect().catch((err) => logger.error({ fn: 'redis', err }, 'Could not connect to Redis'));

export default redisClient;
