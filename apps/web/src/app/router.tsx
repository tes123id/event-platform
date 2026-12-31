import { Suspense, lazy, type ComponentType } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { RequireAuth, RequireSuperAdmin } from '../features/auth/RequireAuth';
import { NotFoundPage } from '../features/misc/NotFoundPage';
import { RouteErrorPage } from '../features/misc/RouteErrorPage';
import { AdminLayout } from './layouts/AdminLayout';
import { DashboardLayout } from './layouts/DashboardLayout';
import { PublicLayout } from './layouts/PublicLayout';

function PageFallback() {
  return <div className="p-6 text-sm text-slate-500">Memuat halaman...</div>;
}

type LazyPageComponent = ComponentType<Record<string, unknown>>;

function L(loader: () => Promise<object>, name: string) {
  const Component = lazy(async () => {
    const module = (await loader()) as Record<string, unknown>;
    return { default: module[name] as LazyPageComponent };
  });
  return function LazyRoute(props: Record<string, unknown>) {
    return (
      <Suspense fallback={<PageFallback />}>
        <Component {...props} />
      </Suspense>
    );
  };
}

const HomePage = L(() => import('../features/public/pages/HomePage'), 'HomePage');
const PublicEventsPage = L(
  () => import('../features/public/pages/PublicEventsPage'),
  'PublicEventsPage',
);
const PublicEventDetailPage = L(
  () => import('../features/public/pages/PublicEventDetailPage'),
  'PublicEventDetailPage',
);
const PublicRegistrationPage = L(
  () => import('../features/public/pages/PublicRegistrationPage'),
  'PublicRegistrationPage',
);
const RegistrationSuccessPage = L(
  () => import('../features/public/pages/RegistrationSuccessPage'),
  'RegistrationSuccessPage',
);
const RegistrationStatusPage = L(
  () => import('../features/public/pages/RegistrationStatusPage'),
  'RegistrationStatusPage',
);
const TicketPage = L(() => import('../features/public/pages/TicketPage'), 'TicketPage');
const PublicCertificatePage = L(
  () => import('../features/certificates/pages/PublicCertificatePage'),
  'PublicCertificatePage',
);
const LegalPage = L(() => import('../features/public/pages/LegalPage'), 'LegalPage');
const LoginPage = L(() => import('../features/auth/pages/LoginPage'), 'LoginPage');
const RegisterPage = L(() => import('../features/auth/pages/RegisterPage'), 'RegisterPage');
const ForgotPasswordPage = L(
  () => import('../features/auth/pages/ForgotPasswordPage'),
  'ForgotPasswordPage',
);
const ResetPasswordPage = L(
  () => import('../features/auth/pages/ResetPasswordPage'),
  'ResetPasswordPage',
);
const AccountStatusPage = L(
  () => import('../features/auth/pages/AccountStatusPage'),
  'AccountStatusPage',
);
const InvitationAcceptPage = L(
  () => import('../features/organizations/pages/InvitationAcceptPage'),
  'InvitationAcceptPage',
);
const DashboardPage = L(() => import('../features/dashboard/pages/DashboardPage'), 'DashboardPage');
const OrganizationsPage = L(
  () => import('../features/organizations/pages/OrganizationsPage'),
  'OrganizationsPage',
);
const OrganizationCreatePage = L(
  () => import('../features/organizations/pages/OrganizationCreatePage'),
  'OrganizationCreatePage',
);
const OrganizationDetailPage = L(
  () => import('../features/organizations/pages/OrganizationDetailPage'),
  'OrganizationDetailPage',
);
const EventsPage = L(() => import('../features/events/pages/EventsPage'), 'EventsPage');
const EventCreatePage = L(
  () => import('../features/events/pages/EventCreatePage'),
  'EventCreatePage',
);
const EventDetailPage = L(
  () => import('../features/events/pages/EventDetailPage'),
  'EventDetailPage',
);
const EventEditPage = L(() => import('../features/events/pages/EventEditPage'), 'EventEditPage');
const CheckinPage = L(() => import('../features/dashboard/pages/CheckinPage'), 'CheckinPage');
const WorkspaceReportsPage = L(
  () => import('../features/reports/pages/WorkspaceReportsPage'),
  'WorkspaceReportsPage',
);
const WorkspaceSettingsPage = L(
  () => import('../features/dashboard/pages/WorkspaceSettingsPage'),
  'WorkspaceSettingsPage',
);
const DownloadAppPage = L(
  () => import('../features/dashboard/pages/DownloadAppPage'),
  'DownloadAppPage',
);

const ProfilePage = L(() => import('../features/auth/pages/ProfilePage'), 'ProfilePage');
const AdminDashboardPage = L(
  () => import('../features/admin/pages/AdminDashboardPage'),
  'AdminDashboardPage',
);
const AdminAuditLogsPage = L(
  () => import('../features/admin/pages/AdminAuditLogsPage'),
  'AdminAuditLogsPage',
);
const AdminExportsPage = L(
  () => import('../features/admin/pages/AdminExportsPage'),
  'AdminExportsPage',
);
const AdminEventsPage = L(
  () => import('../features/admin/pages/AdminEventsPage'),
  'AdminEventsPage',
);
const AdminEventDetailPage = L(
  () => import('../features/admin/pages/AdminEventDetailPage'),
  'AdminEventDetailPage',
);
const AdminOrganizationsPage = L(
  () => import('../features/admin/pages/AdminOrganizationsPage'),
  'AdminOrganizationsPage',
);
const AdminReportsPage = L(
  () => import('../features/admin/pages/AdminReportsPage'),
  'AdminReportsPage',
);
const AdminSettingsPage = L(
  () => import('../features/admin/pages/AdminSettingsPage'),
  'AdminSettingsPage',
);
const AdminUsersPage = L(() => import('../features/admin/pages/AdminUsersPage'), 'AdminUsersPage');
const AdminMobileUpdatePage = L(
  () => import('../features/admin/pages/AdminMobileUpdatePage'),
  'AdminMobileUpdatePage',
);

const router = createBrowserRouter([
  {
    path: '/',
    element: <PublicLayout />,
    errorElement: <RouteErrorPage />,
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
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'organizations', element: <OrganizationsPage /> },
      { path: 'organizations/create', element: <OrganizationCreatePage /> },
      { path: 'organizations/new', element: <OrganizationCreatePage /> },
      { path: 'organizations/:orgId', element: <OrganizationDetailPage /> },
      { path: 'events', element: <EventsPage /> },
      { path: 'events/new', element: <EventCreatePage /> },
      { path: 'events/:eventId', element: <EventDetailPage /> },
      { path: 'events/:eventId/edit', element: <EventEditPage /> },
      { path: 'check-in', element: <CheckinPage /> },
      { path: 'reports', element: <WorkspaceReportsPage /> },
      { path: 'download-app', element: <DownloadAppPage /> },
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
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <AdminDashboardPage /> },
      { path: 'users/moderation', element: <AdminUsersPage mode="moderation" /> },
      { path: 'users', element: <AdminUsersPage mode="list" /> },
      { path: 'organizations', element: <AdminOrganizationsPage /> },
      { path: 'events', element: <AdminEventsPage /> },
      { path: 'events/:eventId', element: <AdminEventDetailPage /> },
      { path: 'reports', element: <AdminReportsPage /> },
      { path: 'audit-logs', element: <AdminAuditLogsPage /> },
      { path: 'mobile-update', element: <AdminMobileUpdatePage /> },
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
