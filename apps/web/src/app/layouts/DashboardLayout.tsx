import type { EventDetail, OrganizationSummary } from '@event-platform/shared';
import { PERMISSION_KEYS } from '@event-platform/shared';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Award,
  BarChart3,
  Building2,
  CalendarDays,
  ClipboardList,
  IdCard,
  LayoutDashboard,
  ListChecks,
  Megaphone,
  Pencil,
  ScanLine,
  Settings,
  Smartphone,
  Ticket,
  Users,
} from 'lucide-react';
import { Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { apiFetch } from '../../lib/api';
import { displayRoleName } from '../../features/organizations/labels';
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
  const roleScope = activeOrganization?.membership?.roleScope;
  const permissions = new Set(activeOrganization?.membership?.permissions ?? []);
  const isManager = roleScope === 'organization';
  const isFieldStaff = roleScope === 'event';
  const canManageParticipants =
    permissions.has(PERMISSION_KEYS.PARTICIPANT_MANAGE) ||
    permissions.has(PERMISSION_KEYS.REGISTRATION_MANAGE) ||
    permissions.has(PERMISSION_KEYS.REGISTRATION_APPROVE) ||
    permissions.has(PERMISSION_KEYS.QR_REISSUE);
  const canManageAttendance =
    permissions.has(PERMISSION_KEYS.ATTENDANCE_SCAN) ||
    permissions.has(PERMISSION_KEYS.ATTENDANCE_MANUAL) ||
    permissions.has(PERMISSION_KEYS.ATTENDANCE_CORRECT);
  const canViewReports = permissions.has(PERMISSION_KEYS.REPORT_VIEW);

  const eventCompanyId = eventQuery.data?.organization.id ?? activeOrganization?.id ?? '';
  const eventContext = Boolean(eventQuery.data && eventCompanyId && (isManager || isFieldStaff));

  const workspaceRole = roleKey
    ? displayRoleName(roleKey, activeOrganization?.membership?.roleName)
    : undefined;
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

    const settingsChildren: NavItem[] = [];

    if (
      permissions.has(PERMISSION_KEYS.EVENT_UPDATE) ||
      permissions.has(PERMISSION_KEYS.EVENT_PUBLISH) ||
      permissions.has(PERMISSION_KEYS.EVENT_ARCHIVE) ||
      permissions.has(PERMISSION_KEYS.EVENT_DELETE) ||
      permissions.has(PERMISSION_KEYS.EVENT_CREATE)
    ) {
      settingsChildren.push({
        label: 'Atur Event',
        to: eventEditLink,
        icon: Pencil,
        end: true,
      });
    }
    if (permissions.has(PERMISSION_KEYS.SESSION_MANAGE)) {
      settingsChildren.push({
        label: 'Sesi',
        to: eventTabLink('sessions'),
        icon: CalendarDays,
        end: true,
        activeTab: 'sessions',
      });
    }
    if (permissions.has(PERMISSION_KEYS.STAFF_MANAGE)) {
      settingsChildren.push({
        label: 'Staff',
        to: eventTabLink('staff'),
        icon: Users,
        end: true,
        activeTab: 'staff',
      });
    }
    if (permissions.has(PERMISSION_KEYS.CUSTOM_FIELD_MANAGE)) {
      settingsChildren.push({
        label: 'Custom field',
        to: eventTabLink('fields'),
        icon: ListChecks,
        end: true,
        activeTab: 'fields',
      });
    }
    if (permissions.has(PERMISSION_KEYS.REGISTRATION_MANAGE)) {
      settingsChildren.push({
        label: 'Tiket peserta',
        to: eventTabLink('ticket_cards'),
        icon: Ticket,
        end: true,
        activeTab: 'ticket_cards',
      });
    }
    if (permissions.has(PERMISSION_KEYS.INVITATION_CARD_MANAGE)) {
      settingsChildren.push({
        label: 'Kartu undangan',
        to: eventTabLink('invitation_cards'),
        icon: IdCard,
        end: true,
        activeTab: 'invitation_cards',
      });
    }
    if (permissions.has(PERMISSION_KEYS.CERTIFICATE_MANAGE)) {
      settingsChildren.push({
        label: 'Sertifikat',
        to: eventTabLink('certificates'),
        icon: Award,
        end: true,
        activeTab: 'certificates',
      });
    }
    if (permissions.has(PERMISSION_KEYS.ANNOUNCEMENT_MANAGE)) {
      settingsChildren.push({
        label: 'Pengumuman',
        to: eventTabLink('announcements'),
        icon: Megaphone,
        end: true,
        activeTab: 'announcements',
      });
    }

    if (isManager) {
      navItems = [
        {
          label: 'Overview Event',
          to: eventOverviewLink,
          icon: LayoutDashboard,
          end: true,
          activeTab: 'overview',
        },
      ];

      if (canManageParticipants) {
        navItems.push({
          label: 'Peserta',
          to: eventTabLink('participants'),
          icon: ClipboardList,
          end: true,
          activeTab: 'participants',
        });
      }
      if (canManageAttendance) {
        navItems.push({
          label: 'Kehadiran',
          to: `/app/check-in?event=${event.id}&org=${eventCompanyId}`,
          icon: ScanLine,
          activeMatch: [{ path: eventBase, tab: 'attendance' }],
        });
      }
      if (canViewReports) {
        navItems.push({
          label: 'Laporan',
          to: reportsLink,
          icon: BarChart3,
        });
      }
      if (settingsChildren.length > 0) {
        navItems.push({
          label: 'Pengaturan',
          icon: Settings,
          children: settingsChildren,
        });
      }
    } else {
      navItems = [
        {
          label: 'Overview Event',
          to: eventOverviewLink,
          icon: LayoutDashboard,
          end: true,
          activeTab: 'overview',
        },
      ];

      if (canManageAttendance) {
        navItems.push({
          label: 'Kehadiran',
          to: `/app/check-in?event=${event.id}&org=${eventCompanyId}`,
          icon: ScanLine,
          activeMatch: [{ path: eventBase, tab: 'attendance' }],
        });
      }
    }

    navItems.unshift({
      label: 'Semua Event',
      to: `/app/events?org=${eventCompanyId}`,
      icon: ArrowLeft,
      end: true,
    });
    navItems.push({ label: 'Download App', to: '/app/download-app', icon: Smartphone });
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
      { label: 'Download App', to: '/app/download-app', icon: Smartphone },
    ];
  } else {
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
      { label: 'Download App', to: '/app/download-app', icon: Smartphone },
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
