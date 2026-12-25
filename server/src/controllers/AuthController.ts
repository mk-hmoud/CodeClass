import logger from '../config/logger';
import { randomBytes } from 'crypto';
import jwt from 'jsonwebtoken';
import { getJwtSecret } from '../config/jwt';
import { findUserByEmail, findUserById, validateUserPassword, setOwnPassword, getSessionState, UserWithPassword } from '../models/AuthModel';
import { passwordProblem } from '../utils/password';
import bcrypt from 'bcrypt';
import { getMaintenanceMode } from '../models/SystemSettingsModel';
import { recordLoginFailure } from '../middleware/RateLimit';
import { badRequest, HttpError, notFound } from '../utils/errors';
import { handler } from '../utils/handler';

const TOKEN_EXPIRY = '24h';

const issueToken = (user: UserWithPassword): string =>
  jwt.sign(
    {
      id: user.user_id,
      email: user.email,
      first_name: user.first_name,
      last_name: user.last_name,
      role: user.role,
      role_id: user.role_id,
      must_change_password: user.must_change_password,
      token_version: user.token_version,
    },
    getJwtSecret(),
    { expiresIn: TOKEN_EXPIRY }
  );

// Compared against when the email is unknown, so that a wrong email takes as
// long to refuse as a wrong password and the timing does not reveal accounts.
const NO_SUCH_USER_HASH = bcrypt.hashSync(randomBytes(16).toString('hex'), 10);


export const login = handler('An error occurred during authentication', async (req, res) => {
  const fn = 'login';
  const { email, password } = req.body;
  if (!email || !password) throw badRequest('Email and password are required');
  if (typeof email !== 'string' || typeof password !== 'string') throw badRequest('Email and password must be text');

  const user = await findUserByEmail(email);
  const correct = user ? await validateUserPassword(user, password) : await bcrypt.compare(password, NO_SUCH_USER_HASH);
  if (!user || !correct) {
    logger.warn({ fn, userId: user?.user_id, ip: req.ip }, `Login failed: ${user ? 'wrong password' : 'no such user'}: ${email}`);
    await recordLoginFailure(req, email);
    throw new HttpError(401, 'Invalid email or password');
  }
  if (user.role !== 'admin' && await getMaintenanceMode()) {
    logger.warn({ fn, userId: user.user_id, role: user.role }, 'Login blocked: platform in maintenance mode');
    res.status(503).json({
      success: false,
      maintenance: true,
      message: 'The platform is currently under maintenance. Please try again later.'
    });
    return;
  }
  logger.info({ fn, userId: user.user_id, role: user.role, ip: req.ip }, `Login successful for email: ${email}`);
  res.json({
    success: true,
    message: 'Login successful',
    token: issueToken(user),
    user: {
      id: user.user_id,
      email: user.email,
      name: `${user.first_name || ''} ${user.last_name || ''}`.trim(),
      role: user.role,
      roleId: user.role_id,
      mustChangePassword: user.must_change_password,
    }
  });
});

const tokenPayload = (token: string): { id: number; token_version?: number } => {
  try {
    return jwt.verify(token, getJwtSecret()) as { id: number; token_version?: number };
  } catch {
    throw new HttpError(401, 'Invalid token');
  }
};

export const validateToken = handler('Could not verify your session. Please try again.', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) throw new HttpError(401, 'No token provided');
  const payload = tokenPayload(token);
  const user = await findUserById(payload.id);
  const session = await getSessionState(payload.id);
  if (!user || !session || session.tokenVersion !== (payload.token_version ?? 0)) {
    logger.warn({ fn: 'validateToken', userId: payload.id }, 'Token refused: account gone or password changed');
    throw new HttpError(401, 'Invalid token');
  }
  res.json({
    success: true,
    user: { id: user.user_id, email: user.email, role: user.role, role_id: user.role_id }
  });
});

/**
 * Lets the signed-in holder replace their own password. Reachable while
 * must_change_password is set -- it is the one thing the middleware still
 * allows -- and returns a fresh token with the flag cleared so the client is
 * not stuck re-prompting against its old one.
 */
export const changeOwnPassword = handler('An error occurred while changing your password', async (req, res) => {
  const fn = 'changeOwnPassword';
  const { id: userId, email } = req.user!;
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) throw badRequest('Current and new password are required');

  const user = await findUserByEmail(email);
  if (!user) throw notFound('User not found');
  // Re-checking the current password keeps a stolen token from being enough
  // to take an account over permanently.
  if (!(await validateUserPassword(user, currentPassword))) {
    logger.warn({ fn, userId }, 'Password change rejected: current password incorrect');
    throw new HttpError(401, 'Current password is incorrect');
  }
  const problem = passwordProblem(newPassword);
  if (problem) throw badRequest(problem);
  if (newPassword === currentPassword) throw badRequest('New password must be different from the current one');

  const tokenVersion = await setOwnPassword(userId, await bcrypt.hash(newPassword, 10));
  logger.info({ fn, userId }, `Password changed by holder ${userId}`);
  res.json({
    success: true,
    message: 'Password updated',
    token: issueToken({ ...user, must_change_password: false, token_version: tokenVersion }),
  });
});
