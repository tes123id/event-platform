import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { AdminDashboardPage } from '../features/admin/pages/AdminDashboardPage';
import { AdminAuditLogsPage } from '../features/admin/pages/AdminAuditLogsPage';
import { AdminReportsPage } from '../features/admin/pages/AdminReportsPage';
import { AdminUsersPage } from '../features/admin/pages/AdminUsersPage';
import { RequireAuth, RequireSuperAdmin } from '../features/auth/RequireAuth';
import { AccountStatusPage } from '../features/auth/pages/AccountStatusPage';
import { LoginPage } from '../features/auth/pages/LoginPage';
import { RegisterPage } from '../features/auth/pages/RegisterPage';
import { CheckinPage } from '../features/dashboard/pages/CheckinPage';
import { DashboardPage } from '../features/dashboard/pages/DashboardPage';
import { EventCreatePage } from '../features/events/pages/EventCreatePage';
import { EventDetailPage } from '../features/events/pages/EventDetailPage';
import { EventEditPage } from '../features/events/pages/EventEditPage';
import { EventsPage } from '../features/events/pages/EventsPage';
import { ComingSoonPage } from '../features/misc/ComingSoonPage';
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
      { path: 'terms', element: <LegalPage kind="terms" /> },
      { path: 'privacy', element: <LegalPage kind="privacy" /> },
    ],
  },
  { path: '/login', element: <LoginPage /> },
  { path: '/register', element: <RegisterPage /> },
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
      { path: 'events/:eventId/reports', element: <EventDetailPage initialTab="reports" /> },
      { path: 'check-in', element: <CheckinPage /> },
      { path: 'reports', element: <WorkspaceReportsPage /> },
      {
        path: 'settings',
        element: (
          <ComingSoonPage
            title="Pengaturan workspace"
            description="Preferensi workspace tingkat lanjut seperti branding dan default event akan tersedia pada fase berikutnya. Profil organisasi dapat dikelola dari halaman organisasi."
            phase="Mendatang"
            backTo="/app"
            backLabel="Kembali ke dashboard"
          />
        ),
      },
      {
        path: 'profile',
        element: (
          <ComingSoonPage
            title="Profil dan keamanan"
            description="Perubahan password dan daftar session aktif akan tersedia pada fase keamanan akun berikutnya."
            phase="Mendatang"
            backTo="/app"
            backLabel="Kembali ke dashboard"
          />
        ),
      },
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
      {
        path: 'organizations',
        element: (
          <ComingSoonPage
            title="Monitoring organisasi"
            description="Daftar organisasi, status, dan aksi suspend/reactivate admin akan tersedia pada fase administrasi lanjutan."
            phase="Mendatang"
            backTo="/admin"
            backLabel="Kembali ke dashboard admin"
          />
        ),
      },
      {
        path: 'events',
        element: (
          <ComingSoonPage
            title="Monitoring event"
            description="Admin dapat memantau event seluruh platform pada fase administrasi lanjutan."
            phase="Mendatang"
            backTo="/admin"
            backLabel="Kembali ke dashboard admin"
          />
        ),
      },
      { path: 'reports', element: <AdminReportsPage /> },
      { path: 'audit-logs', element: <AdminAuditLogsPage /> },
      {
        path: 'settings',
        element: (
          <ComingSoonPage
            title="System settings"
            description="Konfigurasi platform akan tersedia pada fase administrasi lanjutan."
            phase="Mendatang"
            backTo="/admin"
            backLabel="Kembali ke dashboard admin"
          />
        ),
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
