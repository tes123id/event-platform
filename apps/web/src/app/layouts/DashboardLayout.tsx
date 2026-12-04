import type { OrganizationSummary } from '@event-platform/shared';
import { ROLE_KEYS } from '@event-platform/shared';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Building2,
  CalendarDays,
  LayoutDashboard,
  ScanLine,
  Settings,
} from 'lucide-react';
import { Outlet } from 'react-router-dom';
import { apiFetch } from '../../lib/api';
import { AppShell, type NavItem } from './AppShell';
import type { OrganizationRoleKey } from '@event-platform/shared';
import { roleLabel } from '../../features/organizations/labels';

export function DashboardLayout() {
  const organizationsQuery = useQuery({
    queryKey: ['organizations'],
    queryFn: async () => {
      const response = await apiFetch<{ items: OrganizationSummary[] }>('/organizations');
      return response.data.items;
    },
  });

  const organizations = organizationsQuery.data ?? [];
  const roles = new Set(
    organizations
      .map((organization) => organization.membership?.roleKey)
      .filter((role): role is NonNullable<typeof role> => Boolean(role)),
  );
  const hasOrganization = organizations.length > 0;
  const canViewReports =
    roles.has(ROLE_KEYS.ORG_OWNER) ||
    roles.has(ROLE_KEYS.ORG_MANAGER) ||
    roles.has(ROLE_KEYS.EVENT_STAFF);

  const primaryRole = (
    [
      ROLE_KEYS.ORG_OWNER,
      ROLE_KEYS.ORG_MANAGER,
      ROLE_KEYS.EVENT_STAFF,
      ROLE_KEYS.CHECKIN_OPERATOR,
    ] as OrganizationRoleKey[]
  ).find((role) => roles.has(role));
  const workspaceRole = primaryRole ? roleLabel[primaryRole] : undefined;

  const navItems: NavItem[] = [
    { label: 'Dashboard', to: '/app', icon: LayoutDashboard, end: true },
    { label: 'Organisasi', to: '/app/organizations', icon: Building2 },
    ...(hasOrganization
      ? [
          { label: 'Event', to: '/app/events', icon: CalendarDays },
          { label: 'Check-in', to: '/app/check-in', icon: ScanLine },
        ]
      : []),
    ...(canViewReports ? [{ label: 'Laporan', to: '/app/reports', icon: BarChart3 }] : []),
    { label: 'Pengaturan', to: '/app/settings', icon: Settings },
  ];

  return (
    <AppShell navItems={navItems} variant="user" workspaceRole={workspaceRole}>
      <Outlet />
    </AppShell>
  );
}
