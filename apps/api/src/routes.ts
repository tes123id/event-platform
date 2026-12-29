import { Router } from 'express';
import { optionalAuth } from './middlewares/auth';
import { adminRouter } from './modules/admin/admin.routes';
import { publicBrandingRouter } from './modules/branding/public-branding.routes';
import { announcementRouter } from './modules/announcements/announcement.routes';
import { attendanceRouter } from './modules/attendance/attendance.routes';
import { authRouter } from './modules/auth/auth.routes';
import { batchDownloadRouter } from './modules/batch-downloads/batch-download.routes';
import { certificateRouter } from './modules/certificates/certificate.routes';
import { publicCertificateRouter } from './modules/certificates/public-certificate.routes';
import { eventRouter } from './modules/events/event.routes';
import { organizationEventRouter } from './modules/events/organization-event.routes';
import { publicEventRouter } from './modules/events/public-event.routes';
import { invitationCardRouter } from './modules/invitation-cards/invitation-card.routes';
import { invitationRouter } from './modules/organizations/invitation.routes';
import { ticketCardRouter } from './modules/ticket-cards/ticket-card.routes';
import { organizationRouter } from './modules/organizations/organization.routes';
import { publicMobileAppRouter } from './modules/mobile-app/public-mobile-app.routes';
import { notificationRouter } from './modules/notifications/notification.routes';
import { eventRegistrationRouter } from './modules/registrations/event-registration.routes';
import { publicTicketRouter } from './modules/registrations/public-ticket.routes';
import { eventReportRouter } from './modules/reports/event-report.routes';
import { searchRouter } from './modules/search/search.routes';

export const apiRouter = Router();

apiRouter.use(optionalAuth);

apiRouter.get('/', (_req, res) => {
  res.json({
    success: true,
    data: {
      name: 'Event Management Platform API',
      version: 'v1',
      status: 'foundation',
    },
  });
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/attendance', attendanceRouter);
apiRouter.use('/notifications', notificationRouter);
apiRouter.use('/search', searchRouter);
apiRouter.use('/public/branding', publicBrandingRouter);
apiRouter.use('/public/mobile-app/version', publicMobileAppRouter);
apiRouter.use('/public', publicEventRouter);
apiRouter.use('/public/certificates', publicCertificateRouter);
apiRouter.use('/public/tickets', publicTicketRouter);
apiRouter.use('/organizations', organizationRouter);
apiRouter.use('/organizations/:orgId/events', organizationEventRouter);
apiRouter.use('/invitations', invitationRouter);
apiRouter.use('/events/:eventId/announcements', announcementRouter);
apiRouter.use('/events/:eventId/batch-downloads', batchDownloadRouter);
apiRouter.use('/events/:eventId/certificates', certificateRouter);
apiRouter.use('/events/:eventId/invitation-cards', invitationCardRouter);
apiRouter.use('/events/:eventId/ticket-card', ticketCardRouter);
apiRouter.use('/events/:eventId/reports', eventReportRouter);
apiRouter.use('/events', eventRouter);
apiRouter.use('/events/:eventId', eventRegistrationRouter);
apiRouter.use('/admin', adminRouter);
