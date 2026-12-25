import logger from '../config/logger';
import { requestContext } from '../utils/requestContext';
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { getJwtSecret } from '../config/jwt';
import { getMaintenanceMode } from '../models/SystemSettingsModel';
import { getSessionState } from '../models/AuthModel';



declare global {
  namespace Express {
    interface Request {
      user?: {
        id: number;
        email: string;
        first_name?: string;
        last_name?: string;
        role: string;
        role_id: number;
        must_change_password?: boolean;
      };
    }
  }
}

/**
 * Still reachable while a password change is outstanding: the change endpoint
 * itself, plus login and token validation so the client can bootstrap and show
 * the prompt. Everything else is refused -- without this the prompt would be
 * cosmetic, dismissable from the console by anyone who wanted to keep using
 * the password they were handed.
 */
const PATHS_ALLOWED_PENDING_PASSWORD_CHANGE = [
  '/api/auth/change-password',
  '/api/auth/validate-token',
  '/api/auth/login',
];

export const authMiddleware = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const fn = "authMiddleware";
  logger.debug({ fn, url: req.originalUrl }, "Auth middleware invoked");
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      logger.warn({ fn }, "Missing or invalid Authorization header");
      res.status(401).json({
        success: false,
        message: 'Authorization token required',
        code: 'SESSION_ENDED'
      });
      return;
    }
    
    const token = authHeader.split(' ')[1];
    logger.trace({ fn }, "Extracted token from Authorization header");
    
    
    const decoded = jwt.verify(token, getJwtSecret()) as {
      id: number;
      email: string;
      first_name?: string;
      last_name?: string;
      role: string;
      role_id: number;
      must_change_password?: boolean;
      token_version?: number;
    };
    
    logger.debug({ fn, userId: decoded.id, role: decoded.role, role_id: decoded.role_id }, "Token verified successfully");
    req.user = decoded;
    const context = requestContext.getStore();
    if (context) Object.assign(context, { userId: decoded.id, role: decoded.role });

    // One lookup per request, so deleting an account or changing its password
    // ends its sessions now rather than when the token runs out. Tokens from
    // before the version claim existed count as version 0.
    const session = await getSessionState(decoded.id);
    if (!session || session.tokenVersion !== (decoded.token_version ?? 0)) {
      logger.warn({ fn, userId: decoded.id }, "Token refused: account gone or password changed");
      res.status(401).json({ success: false, message: 'Unauthorized', code: 'SESSION_ENDED' });
      return;
    }
    const mustChangePassword = session.mustChangePassword;

    if (mustChangePassword && !PATHS_ALLOWED_PENDING_PASSWORD_CHANGE.includes(req.baseUrl + req.path)) {
      logger.warn(
        { fn, userId: decoded.id, url: req.originalUrl },
        "Request blocked: password change required"
      );
      res.status(403).json({
        success: false,
        code: 'PASSWORD_CHANGE_REQUIRED',
        message: 'You must change your password before continuing.'
      });
      return;
    }

    if (decoded.role !== 'admin' && await getMaintenanceMode()) {
      logger.warn({ fn, userId: decoded.id, role: decoded.role }, "Request blocked: platform in maintenance mode");
      res.status(503).json({
        success: false,
        maintenance: true,
        message: 'The platform is currently under maintenance. Please try again later.'
      });
      return;
    }

    next();
  } catch (error) {
    if (!(error instanceof jwt.JsonWebTokenError)) {
      // Not the caller's fault: a 401 here would sign everyone out whenever
      // the database hiccups.
      logger.error({ fn, error }, `Could not check the session: ${error}`);
      res.status(500).json({ success: false, message: 'Could not verify your session. Please try again.' });
      return;
    }
    logger.warn({ fn, reason: error.message }, "Token refused");
    res.status(401).json({
      success: false,
      message: 'Unauthorized',
      code: 'SESSION_ENDED'
    });
    return;
  }
};

export const requireRole = (roles: string[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const fn= "requireRole";
    logger.debug({ fn, requiredRoles: roles, user: req.user }, "Checking user roles");    
    
    if (!req.user) {
      logger.warn({ fn }, "No user found on request");
      res.status(401).json({
        success: false,
        message: 'Unauthorized'
      });
      return;
    }
    
    if (!roles.includes(req.user.role)) {
      logger.warn(
        { fn, userId: req.user.id, role: req.user.role, allowedRoles: roles },
        "User role not authorized"
      );
      res.status(403).json({
        success: false,
        message: 'Forbidden: insufficient permissions'
      });
      return;
    }
    
    logger.debug({ fn, userId: req.user.id, role: req.user.role }, "User role authorized");
    next();
  };
};

export default { authMiddleware, requireRole };
