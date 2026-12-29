import { randomUUID } from 'crypto';
import { RequestHandler } from 'express';
import logger from '../config/logger';
import { plainAddress } from '../utils/networks';
import { requestContext } from '../utils/requestContext';

/** Polled by every open page and by Docker's health check; only failures matter. */
const POLLED = /^\/api\/(judge\/status|health|language\/languages)\b/;

/**
 * Gives the request an id and writes one line when it is done: path, status,
 * duration, user and the visitor's address. The id is on every log line of the request, in the
 * X-Request-Id header, and in the body of a 5xx reply, so that a user can report it.
 */
export const requestLog: RequestHandler = (req, res, next) => {
  const start = process.hrtime.bigint();
  const requestId = randomUUID().slice(0, 8);
  const context: { requestId: string; userId?: number; role?: string } = { requestId };
  const path = req.originalUrl.split('?')[0];
  // Not known any more once the connection is closed.
  const ip = plainAddress(req.ip);
  res.setHeader('X-Request-Id', requestId);

  const json = res.json.bind(res);
  res.json = (body) =>
    json(res.statusCode >= 500 && body && typeof body === 'object' ? { ...body, requestId } : body);

  res.on('close', () =>
    requestContext.run(context, () => {
      const ms = Math.round(Number(process.hrtime.bigint() - start) / 1e6);
      const quiet = req.method === 'GET' && res.statusCode < 400 && POLLED.test(path);
      const line = { method: req.method, path, status: res.statusCode, ms, ip, ...(res.writableFinished ? {} : { aborted: true }) };
      logger[res.statusCode >= 500 ? 'error' : quiet ? 'debug' : 'info'](line, `${req.method} ${path} ${res.statusCode} ${ms}ms`);
    })
  );

  requestContext.run(context, next);
};
