import type { PermissionKey } from '@event-platform/shared';
import type { RequestHandler } from 'express';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '../lib/app-error';
import { getRouteParam } from '../lib/params';
import { ensureEventWritable, getEventAccess } from '../modules/events/event.service';

export function requireEventAccess(permission?: PermissionKey): RequestHandler {
  return async (req, _res, next) => {
    try {
      if (!req.user) {
        next(new UnauthorizedError());
        return;
      }

      const eventId = getRouteParam(req, 'eventId');
      const access = await getEventAccess(req.user.id, eventId);

      if (!access) {
        next(new NotFoundError('Event tidak ditemukan.'));
        return;
      }

      req.eventAccess = access;

      if (permission && !access.permissions.includes(permission)) {
        next(new ForbiddenError('Anda tidak memiliki izin untuk aksi event ini.'));
        return;
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}

export const requireEventWritable: RequestHandler = (req, _res, next) => {
  if (!req.eventAccess) {
    next(new NotFoundError('Event tidak ditemukan.'));
    return;
  }

  try {
    ensureEventWritable(req.eventAccess);
    next();
  } catch (error) {
    next(error);
  }
};
