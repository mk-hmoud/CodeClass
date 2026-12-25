import { AsyncLocalStorage } from 'async_hooks';

export interface RequestContext {
  requestId: string;
  userId?: number;
  role?: string;
}

/** Who and what the current code is running for. The logger adds it to every
 *  line, so log calls never need to pass the user along. */
export const requestContext = new AsyncLocalStorage<RequestContext>();
