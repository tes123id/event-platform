import {
  BarChart3,
  Building2,
  CalendarDays,
  LayoutDashboard,
  ScrollText,
  Settings,
  Users,
} from 'lucide-react';
import { Outlet } from 'react-router-dom';
import { AppShell, type NavItem } from './AppShell';

const navItems: NavItem[] = [
  { label: 'Dashboard', to: '/admin', icon: LayoutDashboard, end: true },
  { label: 'Pengguna', to: '/admin/users', icon: Users },
  { label: 'Organisasi', to: '/admin/organizations', icon: Building2 },
  { label: 'Event', to: '/admin/events', icon: CalendarDays },
  { label: 'Laporan', to: '/admin/reports', icon: BarChart3 },
  { label: 'Audit Log', to: '/admin/audit-logs', icon: ScrollText },
  { label: 'Pengaturan', to: '/admin/settings', icon: Settings },
];

export function AdminLayout() {
  return (
    <AppShell navItems={navItems} variant="admin">
      <Outlet />
    </AppShell>
  );
}
