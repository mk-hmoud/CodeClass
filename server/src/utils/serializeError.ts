/** Only these reach the log. Errors can carry whole requests, with keys, tokens
 *  or a student's code in them. */
const SAFE_FIELDS = ['code', 'status', 'detail', 'constraint', 'table', 'column'] as const;

export const serializeError = (error: unknown): unknown => {
  if (!(error instanceof Error)) return error;
  const extra = error as Error & Record<string, unknown>;
  const out: Record<string, unknown> = { type: error.name, message: error.message, stack: error.stack };
  for (const field of SAFE_FIELDS) if (extra[field] !== undefined) out[field] = extra[field];
  return out;
};
