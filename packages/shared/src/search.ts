import { z } from 'zod';
import { USER_STATUSES } from './constants';

export const globalSearchQuerySchema = z.object({
  q: z.string().trim().min(2).max(80),
});

export type GlobalSearchQuery = z.infer<typeof globalSearchQuerySchema>;

export interface GlobalSearchResult {
  organizations: Array<{
    id: string;
    name: string;
    slug: string;
  }>;
  events: Array<{
    id: string;
    name: string;
    slug: string;
    status: string;
    startsAt: string;
    timezone: string;
    organizationName: string;
  }>;
  participants: Array<{
    registrationId: string;
    participantId: string;
    participantName: string;
    participantEmail: string | null;
    registrationNumber: string;
    eventId: string;
    eventName: string;
  }>;
  users: Array<{
    id: string;
    name: string;
    email: string;
    status: (typeof USER_STATUSES)[number];
  }>;
}
