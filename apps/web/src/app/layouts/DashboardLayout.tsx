import {
  BarChart3,
  Building2,
  CalendarDays,
  LayoutDashboard,
  ScanLine,
  Settings,
} from 'lucide-react';
import { Outlet } from 'react-router-dom';
import { AppShell, type NavItem } from './AppShell';

const navItems: NavItem[] = [
  { label: 'Dashboard', to: '/app', icon: LayoutDashboard, end: true },
  { label: 'Organisasi', to: '/app/organizations', icon: Building2 },
  { label: 'Event', to: '/app/events', icon: CalendarDays },
  { label: 'Check-in', to: '/app/check-in', icon: ScanLine },
  { label: 'Laporan', to: '/app/reports', icon: BarChart3 },
  { label: 'Pengaturan', to: '/app/settings', icon: Settings },
];

export function DashboardLayout() {
  return (
    <AppShell navItems={navItems} variant="user">
      <Outlet />
    </AppShell>
  );
}
