import type { Request, RequestHandler } from 'express';
import { AppError, ForbiddenError, UnauthorizedError } from '../lib/app-error';
import { SESSION_COOKIE } from '../lib/cookies';
import { getSessionUser } from '../modules/auth/auth.service';

function getSessionToken(req: Request): string | undefined {
  const token = req.cookies?.[SESSION_COOKIE] as unknown;
  return typeof token === 'string' && token.length > 0 ? token : undefined;
}

export const optionalAuth: RequestHandler = async (req, _res, next) => {
  try {
    const user = await getSessionUser(getSessionToken(req));
    if (user) {
      req.user = user;
    }
    next();
  } catch (error) {
    next(error);
  }
};

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.user) {
    next(new UnauthorizedError());
    return;
  }
  next();
};

export const requireApproved: RequestHandler = (req, _res, next) => {
  if (!req.user) {
    next(new UnauthorizedError());
    return;
  }

  if (req.user.status !== 'approved' && !req.user.isSuperAdmin) {
    next(
      new AppError(
        403,
        `ACCOUNT_${req.user.status.toUpperCase()}`,
        'Akun Anda belum memiliki akses penuh. Silakan tunggu keputusan admin.',
      ),
    );
    return;
  }

  next();
};

export const requireSuperAdmin: RequestHandler = (req, _res, next) => {
  if (!req.user) {
    next(new UnauthorizedError());
    return;
  }

  if (!req.user.isSuperAdmin) {
    next(new ForbiddenError('Akses khusus admin platform.'));
    return;
  }

  next();
};
