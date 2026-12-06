import type { OrganizationSummary } from '@event-platform/shared';
import { useQuery } from '@tanstack/react-query';
import { Building2 } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { apiFetch } from '../../../lib/api';

export function DashboardContextSwitcher() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const organizationsQuery = useQuery({
    queryKey: ['organizations'],
    queryFn: async () => {
      const response = await apiFetch<{ items: OrganizationSummary[] }>('/organizations');
      return response.data.items;
    },
  });

  const organizations = useMemo(() => organizationsQuery.data ?? [], [organizationsQuery.data]);
  const organizationId = searchParams.get('org') ?? organizations[0]?.id ?? '';
  const organization = organizations.find((item) => item.id === organizationId);

  useEffect(() => {
    if (searchParams.get('org') || !organizations[0]) {
      return;
    }

    const params = new URLSearchParams(searchParams);
    params.set('org', organizations[0].id);
    setSearchParams(params, { replace: true });
  }, [organizations, searchParams, setSearchParams]);

  function changeOrganization(nextOrganizationId: string) {
    const params = new URLSearchParams(location.search);
    params.set('org', nextOrganizationId);
    params.delete('event');
    params.delete('session');
    const isEventDetail = /^\/app\/events\/[^/]+/.test(location.pathname);
    navigate(
      {
        pathname: isEventDetail ? '/app' : location.pathname,
        search: params.toString(),
      },
      { replace: false },
    );
  }

  if (organizations.length === 0) {
    return null;
  }

  return (
    <div className="hidden items-center gap-2 md:flex">
      <div className="flex items-center gap-1.5">
        <Building2 className="size-4 text-slate-400" aria-hidden="true" />
        <SearchableSelect
          value={organization?.id ?? ''}
          onChange={changeOrganization}
          options={organizations.map((item) => ({
            value: item.id,
            label: item.name,
          }))}
          placeholder="Organisasi"
          searchPlaceholder="Cari organisasi..."
          ariaLabel="Switch organisasi"
          size="sm"
          className="w-36 lg:w-44"
        />
      </div>
    </div>
  );
}
