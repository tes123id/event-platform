import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { buttonClasses } from '../../components/ui/Button';
import { Logo } from '../../components/ui/Logo';
import { ThemeToggle } from '../../components/ui/ThemeToggle';
import { useAuth } from '../../features/auth/AuthProvider';
import { useBranding } from '../../features/branding/BrandingProvider';
import { cn } from '../../lib/cn';

const navItems = [
  { label: 'Event', to: '/events' },
  { label: 'Cek Status', to: '/registration/status' },
];

export function PublicLayout() {
  const { user } = useAuth();
  const branding = useBranding();
  const [menuOpen, setMenuOpen] = useState(false);
  const dashboardPath = user?.isSuperAdmin ? '/admin' : '/app';

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Logo />

          <nav className="hidden items-center gap-1 md:flex" aria-label="Navigasi publik">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-slate-100 text-slate-900'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden items-center gap-2 md:flex">
            <ThemeToggle />
            {user ? (
              <Link to={dashboardPath} className={buttonClasses({ size: 'sm' })}>
                Dashboard
              </Link>
            ) : (
              <>
                <Link to="/login" className={buttonClasses({ variant: 'ghost', size: 'sm' })}>
                  Masuk
                </Link>
                <Link to="/register" className={buttonClasses({ size: 'sm' })}>
                  Daftar Penyelenggara
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 md:hidden"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={menuOpen ? 'Tutup menu' : 'Buka menu'}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>

        {menuOpen ? (
          <div className="border-t border-slate-100 bg-white px-4 py-3 md:hidden">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Tema</span>
              <ThemeToggle />
            </div>
            <div className="space-y-1">
              {navItems.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMenuOpen(false)}
                  className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  {item.label}
                </Link>
              ))}
            </div>
            <div className="mt-3 grid gap-2 border-t border-slate-100 pt-3">
              {user ? (
                <Link
                  to={dashboardPath}
                  onClick={() => setMenuOpen(false)}
                  className={buttonClasses({ size: 'sm' })}
                >
                  Buka Dashboard
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    onClick={() => setMenuOpen(false)}
                    className={buttonClasses({ variant: 'secondary', size: 'sm' })}
                  >
                    Masuk
                  </Link>
                  <Link
                    to="/register"
                    onClick={() => setMenuOpen(false)}
                    className={buttonClasses({ size: 'sm' })}
                  >
                    Daftar Penyelenggara
                  </Link>
                </>
              )}
            </div>
          </div>
        ) : null}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-8 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>© 2026 {branding.platformName}.</p>
          <div className="flex items-center gap-5">
            <Link to="/terms" className="hover:text-slate-900">
              Ketentuan
            </Link>
            <Link to="/privacy" className="hover:text-slate-900">
              Privasi
            </Link>
            <Link
              to={user ? dashboardPath : '/login'}
              className="font-medium text-brand-600 hover:text-brand-700"
            >
              Dashboard
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
