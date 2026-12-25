import {
  BarChart3,
  Building2,
  CalendarDays,
  FolderDown,
  LayoutDashboard,
  ScrollText,
  Settings,
  Smartphone,
  UserCheck,
  Users,
} from 'lucide-react';
import { Outlet } from 'react-router-dom';
import { AppShell, type NavItem } from './AppShell';

const navItems: NavItem[] = [
  { label: 'Dashboard', to: '/admin', icon: LayoutDashboard, end: true },
  { label: 'Moderasi Pengguna', to: '/admin/users/moderation', icon: UserCheck },
  { label: 'List Pengguna', to: '/admin/users', icon: Users, end: true },
  { label: 'Organisasi', to: '/admin/organizations', icon: Building2 },
  { label: 'Event', to: '/admin/events', icon: CalendarDays },
  { label: 'Laporan', to: '/admin/reports', icon: BarChart3 },
  { label: 'Audit Log', to: '/admin/audit-logs', icon: ScrollText },
  { label: 'Export', to: '/admin/exports', icon: FolderDown },
  { label: 'Update Mobile', to: '/admin/mobile-update', icon: Smartphone },
  { label: 'Pengaturan', to: '/admin/settings', icon: Settings },
];

export function AdminLayout() {
  return (
    <AppShell navItems={navItems} variant="admin">
      <Outlet />
    </AppShell>
  );
}
