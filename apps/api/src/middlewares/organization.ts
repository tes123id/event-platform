import type { PermissionKey } from '@event-platform/shared';
import type { RequestHandler } from 'express';
import { AppError, ForbiddenError, NotFoundError, UnauthorizedError } from '../lib/app-error';
import { getRouteParam } from '../lib/params';
import { getOrganizationAccess } from '../modules/organizations/organization.service';

export function requireOrganizationAccess(permission?: PermissionKey): RequestHandler {
  return async (req, _res, next) => {
    try {
      if (!req.user) {
        next(new UnauthorizedError());
        return;
      }

      const organizationId = getRouteParam(req, 'orgId');
      const access = await getOrganizationAccess(req.user.id, organizationId);

      if (!access) {
        next(new NotFoundError('Organisasi tidak ditemukan.'));
        return;
      }

      req.organizationAccess = access;

      if (permission && !access.permissions.includes(permission)) {
        next(new ForbiddenError('Anda tidak memiliki izin untuk aksi organisasi ini.'));
        return;
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}

export const requireOrganizationOwner: RequestHandler = (req, _res, next) => {
  if (!req.organizationAccess) {
    next(new NotFoundError('Organisasi tidak ditemukan.'));
    return;
  }

  if (req.organizationAccess.membership.roleKey !== 'org_owner') {
    next(new ForbiddenError('Aksi ini hanya dapat dilakukan oleh owner organisasi.'));
    return;
  }

  next();
};

export const requireOrganizationWritable: RequestHandler = (req, _res, next) => {
  if (!req.organizationAccess) {
    next(new NotFoundError('Organisasi tidak ditemukan.'));
    return;
  }

  const status = req.organizationAccess.organization.status;

  if (status === 'active') {
    next();
    return;
  }

  next(
    new AppError(
      403,
      status === 'suspended' ? 'ORGANIZATION_SUSPENDED' : 'ORGANIZATION_ARCHIVED',
      status === 'suspended'
        ? 'Organisasi sedang ditangguhkan dan tidak dapat melakukan perubahan.'
        : 'Organisasi sudah diarsipkan dan bersifat read-only.',
    ),
  );
};
