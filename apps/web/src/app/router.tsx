import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { AdminDashboardPage } from '../features/admin/pages/AdminDashboardPage';
import { AdminAuditLogsPage } from '../features/admin/pages/AdminAuditLogsPage';
import { AdminExportsPage } from '../features/admin/pages/AdminExportsPage';
import { AdminEventsPage } from '../features/admin/pages/AdminEventsPage';
import { AdminOrganizationsPage } from '../features/admin/pages/AdminOrganizationsPage';
import { AdminReportsPage } from '../features/admin/pages/AdminReportsPage';
import { AdminSettingsPage } from '../features/admin/pages/AdminSettingsPage';
import { AdminUsersPage } from '../features/admin/pages/AdminUsersPage';
import { RequireAuth, RequireSuperAdmin } from '../features/auth/RequireAuth';
import { PublicCertificatePage } from '../features/certificates/pages/PublicCertificatePage';
import { AccountStatusPage } from '../features/auth/pages/AccountStatusPage';
import { ForgotPasswordPage } from '../features/auth/pages/ForgotPasswordPage';
import { LoginPage } from '../features/auth/pages/LoginPage';
import { ProfilePage } from '../features/auth/pages/ProfilePage';
import { RegisterPage } from '../features/auth/pages/RegisterPage';
import { ResetPasswordPage } from '../features/auth/pages/ResetPasswordPage';
import { CheckinPage } from '../features/dashboard/pages/CheckinPage';
import { DashboardPage } from '../features/dashboard/pages/DashboardPage';
import { WorkspaceSettingsPage } from '../features/dashboard/pages/WorkspaceSettingsPage';
import { EventCreatePage } from '../features/events/pages/EventCreatePage';
import { EventDetailPage } from '../features/events/pages/EventDetailPage';
import { EventEditPage } from '../features/events/pages/EventEditPage';
import { EventsPage } from '../features/events/pages/EventsPage';
import { NotFoundPage } from '../features/misc/NotFoundPage';
import { InvitationAcceptPage } from '../features/organizations/pages/InvitationAcceptPage';
import { OrganizationDetailPage } from '../features/organizations/pages/OrganizationDetailPage';
import { OrganizationsPage } from '../features/organizations/pages/OrganizationsPage';
import { HomePage } from '../features/public/pages/HomePage';
import { LegalPage } from '../features/public/pages/LegalPage';
import { PublicEventDetailPage } from '../features/public/pages/PublicEventDetailPage';
import { PublicEventsPage } from '../features/public/pages/PublicEventsPage';
import { PublicRegistrationPage } from '../features/public/pages/PublicRegistrationPage';
import { RegistrationStatusPage } from '../features/public/pages/RegistrationStatusPage';
import { RegistrationSuccessPage } from '../features/public/pages/RegistrationSuccessPage';
import { TicketPage } from '../features/public/pages/TicketPage';
import { WorkspaceReportsPage } from '../features/reports/pages/WorkspaceReportsPage';
import { AdminLayout } from './layouts/AdminLayout';
import { DashboardLayout } from './layouts/DashboardLayout';
import { PublicLayout } from './layouts/PublicLayout';

const router = createBrowserRouter([
  {
    path: '/',
    element: <PublicLayout />,
    errorElement: <NotFoundPage />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'events', element: <PublicEventsPage /> },
      { path: 'events/:slug', element: <PublicEventDetailPage /> },
      { path: 'events/:slug/register', element: <PublicRegistrationPage /> },
      { path: 'registration/success', element: <RegistrationSuccessPage /> },
      { path: 'registration/status', element: <RegistrationStatusPage /> },
      { path: 'q/:token', element: <TicketPage /> },
      { path: 'certificates/:code', element: <PublicCertificatePage /> },
      { path: 'terms', element: <LegalPage kind="terms" /> },
      { path: 'privacy', element: <LegalPage kind="privacy" /> },
    ],
  },
  { path: '/login', element: <LoginPage /> },
  { path: '/register', element: <RegisterPage /> },
  { path: '/forgot-password', element: <ForgotPasswordPage /> },
  { path: '/reset-password', element: <ResetPasswordPage /> },
  { path: '/account-status', element: <AccountStatusPage /> },
  { path: '/invitations/:token', element: <InvitationAcceptPage /> },
  {
    path: '/app',
    element: (
      <RequireAuth>
        <DashboardLayout />
      </RequireAuth>
    ),
    errorElement: <NotFoundPage />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'organizations', element: <OrganizationsPage /> },
      { path: 'organizations/:orgId', element: <OrganizationDetailPage /> },
      { path: 'events', element: <EventsPage /> },
      { path: 'events/new', element: <EventCreatePage /> },
      { path: 'events/:eventId', element: <EventDetailPage /> },
      { path: 'events/:eventId/edit', element: <EventEditPage /> },
      { path: 'check-in', element: <CheckinPage /> },
      { path: 'reports', element: <WorkspaceReportsPage /> },
      { path: 'settings', element: <WorkspaceSettingsPage /> },
      { path: 'profile', element: <ProfilePage /> },
    ],
  },
  {
    path: '/admin',
    element: (
      <RequireSuperAdmin>
        <AdminLayout />
      </RequireSuperAdmin>
    ),
    errorElement: <NotFoundPage />,
    children: [
      { index: true, element: <AdminDashboardPage /> },
      { path: 'users', element: <AdminUsersPage /> },
      { path: 'organizations', element: <AdminOrganizationsPage /> },
      { path: 'events', element: <AdminEventsPage /> },
      { path: 'reports', element: <AdminReportsPage /> },
      { path: 'audit-logs', element: <AdminAuditLogsPage /> },
      { path: 'exports', element: <AdminExportsPage /> },
      { path: 'settings', element: <AdminSettingsPage /> },
      { path: 'profile', element: <ProfilePage /> },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
