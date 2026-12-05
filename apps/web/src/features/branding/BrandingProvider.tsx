/* eslint-disable react-refresh/only-export-components */
import { useQuery } from '@tanstack/react-query';
import { DEFAULT_BRANDING, type PublicBranding } from '@event-platform/shared';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { apiFetch } from '../../lib/api';

const BrandingContext = createContext<PublicBranding>(DEFAULT_BRANDING);

export function BrandingProvider({ children }: { children: ReactNode }) {
  const query = useQuery({
    queryKey: ['branding'],
    queryFn: async (): Promise<PublicBranding> => {
      const response = await apiFetch<PublicBranding>('/public/branding', { cache: 'no-store' });
      return response.data;
    },
    staleTime: 60_000,
    retry: 1,
  });

  const branding = query.data ?? DEFAULT_BRANDING;

  useEffect(() => {
    const root = document.documentElement;
    const previousName = root.dataset.brandingName;
    let title = document.title;

    if (!title.trim() || title === 'EventPlatform — Event Management Platform') {
      title = `${branding.platformName} — Event Management Platform`;
    } else if (previousName && title.includes(previousName)) {
      title = title.split(previousName).join(branding.platformName);
    } else if (title.includes('EventPlatform')) {
      title = title.split('EventPlatform').join(branding.platformName);
    }

    document.title = title;
    root.dataset.brandingName = branding.platformName;

    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const currentDescription = description?.getAttribute('content') ?? '';

    if (
      !currentDescription ||
      currentDescription.startsWith('EventPlatform —') ||
      (previousName && currentDescription.startsWith(`${previousName} —`))
    ) {
      description?.setAttribute(
        'content',
        `${branding.platformName} — kelola event, peserta, registrasi, QR check-in, dan laporan dalam satu platform.`,
      );
    }
  }, [branding.platformName]);

  useEffect(() => {
    const linkId = 'branding-favicon';
    let link = document.getElementById(linkId) as HTMLLinkElement | null;

    if (!branding.faviconUrl) {
      link?.remove();
      return;
    }

    if (!link) {
      link = document.createElement('link');
      link.id = linkId;
      link.rel = 'icon';
      document.head.appendChild(link);
    }

    link.href = branding.faviconUrl;
  }, [branding.faviconUrl]);

  return <BrandingContext.Provider value={branding}>{children}</BrandingContext.Provider>;
}

export function useBranding(): PublicBranding {
  return useContext(BrandingContext);
}
