import { config } from 'dotenv';
config({ path: `${__dirname}/../../../.env` });
import pino from 'pino';
import { maskEmails } from '../utils/maskEmails';
import { requestContext } from '../utils/requestContext';
import { serializeError } from '../utils/serializeError';

const isDevelopment = process.env.NODE_ENV === 'development';
/**
 * PINO CONFIGURATION
 */
const logger = pino(
  {
    level: process.env.LOG_LEVEL || (isDevelopment ? 'debug' : 'info'),
    
    // Logs are kept and copied around, so no line may carry a full address.
    hooks: { streamWrite: maskEmails },

    // Pino only writes out errors named `err`; under any other name they become {}.
    serializers: { err: serializeError, error: serializeError },

    mixin: () => ({ ...requestContext.getStore() }),

    formatters: {
      level: (label) => {
        return { level: label.toUpperCase() };
      },
    },

    ...(isDevelopment && {
      transport: {
        target: 'pino-pretty',
        options: {
          colorize: true, // Colorizes the level and message
          translateTime: 'SYS:standard', // YYYY-mm-dd HH:MM:ss
          ignore: 'pid,hostname', // Removes these fields
          messageFormat: '{msg}', // Ensure message is clear
          singleLine: false, // Set to true if you want compact logs
        },
      },
    }),
  },
  !isDevelopment ? pino.destination({ dest: 1, sync: false }) : undefined
);

export default logger;