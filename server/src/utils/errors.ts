/**
 * An error with the answer the caller should get: any code may throw it, and
 * the error handler in app.ts replies with this status and message. Every other
 * error becomes a 500 and is logged. `cause` is the real reason when the answer
 * hides one; it is logged too.
 */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly cause?: unknown
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const badRequest = (message: string) => new HttpError(400, message);
export const forbidden = (message: string) => new HttpError(403, message);
export const notFound = (message: string) => new HttpError(404, message);
export const conflict = (message: string) => new HttpError(409, message);

/** Whether Postgres refused a row because an equal one already exists. */
export const isDuplicate = (error: unknown): boolean => (error as { code?: unknown } | null)?.code === '23505';

/** Runs `work`; if it fails for a reason without an answer of its own, the
 *  caller gets this one instead. */
export const orAnswer = async <T>(status: number, message: string, work: () => Promise<T>): Promise<T> => {
  try {
    return await work();
  } catch (error) {
    throw error instanceof HttpError ? error : new HttpError(status, message, error);
  }
};
