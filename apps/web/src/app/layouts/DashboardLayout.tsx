import type { EventDetail, OrganizationSummary } from '@event-platform/shared';
import { ROLE_KEYS } from '@event-platform/shared';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Award,
  BarChart3,
  Building2,
  CalendarDays,
  ClipboardList,
  LayoutDashboard,
  ListChecks,
  Megaphone,
  Pencil,
  ScanLine,
  Settings,
  Users,
} from 'lucide-react';
import { Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { apiFetch } from '../../lib/api';
import { roleLabel } from '../../features/organizations/labels';
import { formatEventDate } from '../../features/events/event-utils';
import { AppShell, type NavItem } from './AppShell';

export function DashboardLayout() {
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const organizationsQuery = useQuery({
    queryKey: ['organizations'],
    queryFn: async () => {
      const response = await apiFetch<{ items: OrganizationSummary[] }>('/organizations');
      return response.data.items;
    },
  });

  const eventId =
    location.pathname.match(
      /^\/app\/events\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/,
    )?.[1] ??
    searchParams.get('event') ??
    '';

  const eventQuery = useQuery({
    queryKey: ['event', eventId],
    queryFn: async () => {
      const response = await apiFetch<{ event: EventDetail }>(`/events/${eventId}`);
      return response.data.event;
    },
    enabled: Boolean(eventId),
    retry: false,
  });

  const organizations = organizationsQuery.data ?? [];
  const organizationParam = searchParams.get('org');
  const activeOrganization =
    organizations.find((organization) => organization.id === eventQuery.data?.organization.id) ??
    organizations.find((organization) => organization.id === organizationParam) ??
    organizations[0];
  const roleKey = activeOrganization?.membership?.roleKey;
  const isManager = roleKey === ROLE_KEYS.ORG_OWNER || roleKey === ROLE_KEYS.ORG_MANAGER;
  const isFieldStaff = roleKey === ROLE_KEYS.EVENT_STAFF || roleKey === ROLE_KEYS.CHECKIN_OPERATOR;

  const eventCompanyId = eventQuery.data?.organization.id ?? activeOrganization?.id ?? '';
  const eventContext = Boolean(eventQuery.data && eventCompanyId && (isManager || isFieldStaff));

  const workspaceRole = roleKey ? roleLabel[roleKey] : undefined;
  let navItems: NavItem[] = [];
  let sidebarContext: { title: string; subtitle: string } | undefined;

  if (eventContext && eventQuery.data) {
    const event = eventQuery.data;
    sidebarContext = {
      title: event.name,
      subtitle: formatEventDate(event.startsAt, event.timezone),
    };
    const eventBase = `/app/events/${event.id}`;
    const eventOverviewLink = `${eventBase}?org=${eventCompanyId}`;
    const eventTabLink = (tab: string) => `${eventBase}?tab=${tab}&org=${eventCompanyId}`;
    const eventEditLink = `${eventBase}/edit?org=${eventCompanyId}`;
    const reportsLink = `/app/reports?event=${event.id}&org=${eventCompanyId}`;

    if (isManager) {
      navItems = [
        {
          label: 'Overview Event',
          to: eventOverviewLink,
          icon: LayoutDashboard,
          end: true,
          activeTab: 'overview',
        },
        {
          label: 'Peserta',
          to: eventTabLink('participants'),
          icon: ClipboardList,
          end: true,
          activeTab: 'participants',
        },
        {
          label: 'Kehadiran',
          to: `/app/check-in?event=${event.id}&org=${eventCompanyId}`,
          icon: ScanLine,
          activeMatch: [{ path: eventBase, tab: 'attendance' }],
        },
        {
          label: 'Laporan',
          to: reportsLink,
          icon: BarChart3,
        },
        {
          label: 'Pengaturan',
          icon: Settings,
          children: [
            {
              label: 'Edit event',
              to: eventEditLink,
              icon: Pencil,
              end: true,
            },
            {
              label: 'Sesi',
              to: eventTabLink('sessions'),
              icon: CalendarDays,
              end: true,
              activeTab: 'sessions',
            },
            {
              label: 'Staff',
              to: eventTabLink('staff'),
              icon: Users,
              end: true,
              activeTab: 'staff',
            },
            {
              label: 'Custom field',
              to: eventTabLink('fields'),
              icon: ListChecks,
              end: true,
              activeTab: 'fields',
            },
            {
              label: 'Sertifikat',
              to: eventTabLink('certificates'),
              icon: Award,
              end: true,
              activeTab: 'certificates',
            },
            {
              label: 'Pengumuman',
              to: eventTabLink('announcements'),
              icon: Megaphone,
              end: true,
              activeTab: 'announcements',
            },
          ],
        },
      ];
    } else {
      navItems = [
        {
          label: 'Overview Event',
          to: eventOverviewLink,
          icon: LayoutDashboard,
          end: true,
          activeTab: 'overview',
        },
        {
          label: 'Kehadiran',
          to: `/app/check-in?event=${event.id}&org=${eventCompanyId}`,
          icon: ScanLine,
          activeMatch: [{ path: eventBase, tab: 'attendance' }],
        },
      ];
    }

    navItems.unshift({
      label: 'Semua Event',
      to: `/app/events?org=${eventCompanyId}`,
      icon: ArrowLeft,
      end: true,
    });
  } else if (isManager) {
    navItems = [
      { label: 'Dashboard', to: '/app', icon: LayoutDashboard, end: true },
      { label: 'Organisasi', to: '/app/organizations', icon: Building2 },
      ...(activeOrganization
        ? [
            {
              label: 'Event',
              to: `/app/events?org=${activeOrganization.id}`,
              icon: CalendarDays,
            },
          ]
        : []),
    ];
  } else {
    navItems = [
      { label: 'Dashboard', to: '/app', icon: LayoutDashboard, end: true },
      ...(activeOrganization
        ? [
            {
              label: 'Event',
              to: `/app/events?org=${activeOrganization.id}`,
              icon: CalendarDays,
            },
          ]
        : []),
    ];
  }

  return (
    <AppShell
      navItems={navItems}
      variant="user"
      workspaceRole={workspaceRole}
      sidebarContext={sidebarContext}
    >
      <Outlet />
    </AppShell>
  );
}
