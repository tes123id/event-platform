import type { AuthUser } from '@event-platform/shared';
import type { EventAccess } from '../modules/events/event.service';
import type { OrganizationAccess } from '../modules/organizations/organization.service';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      organizationAccess?: OrganizationAccess;
      eventAccess?: EventAccess;
    }
  }
}

export {};
