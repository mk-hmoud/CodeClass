/**
 * The secret every session token is signed and verified with. There is no
 * fallback: a default baked into the source would let anyone who has read the
 * repo mint a token for any user, admin included, so a server without a real
 * secret refuses to start instead of running wide open.
 */
const KNOWN_PLACEHOLDERS = new Set([
  'your_jwt_secret_key',
  'change_this_to_a_long_random_secret',
]);

const loadJwtSecret = (): string => {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret) {
    throw new Error('JWT_SECRET is not set. Add a long random value to .env (e.g. `openssl rand -hex 32`).');
  }
  if (KNOWN_PLACEHOLDERS.has(secret)) {
    throw new Error('JWT_SECRET is still the example placeholder. Replace it with a long random value.');
  }
  return secret;
};

let cached: string | undefined;

/** Read lazily: in local dev the root .env is loaded by config/db.ts, which may
 *  be imported after the modules that sign or verify tokens. server.ts calls
 *  this once at startup so a missing secret stops the process immediately. */
export const getJwtSecret = (): string => (cached ??= loadJwtSecret());
