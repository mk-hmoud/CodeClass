import { Request, RequestHandler, Response } from 'express';

/**
 * A route's own work. Whatever it throws goes to the error handler in app.ts,
 * which answers with `failure` when the error has no message meant for the user.
 */
export const handler = (failure: string, work: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  async (req, res, next) => {
    try {
      await work(req, res);
    } catch (error) {
      res.locals.failure = failure;
      next(error);
    }
  };
