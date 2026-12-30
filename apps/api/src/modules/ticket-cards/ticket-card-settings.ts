import type { TicketCardSettings } from '@event-platform/shared';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { eventSettings } from '../../db/schema';

export const DEFAULT_TICKET_CARD_SETTINGS: TicketCardSettings = {
  backgroundImageUrl: null,
  headerImageUrl: null,
  accentColor: '#4f46e5',
  showHeaderText: true,
};

type StoredSettings = {
  ticketCard?: Partial<TicketCardSettings>;
};

function parseHexColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)
    ? value.toLowerCase()
    : fallback;
}

export function parseTicketCardSettings(raw: unknown): TicketCardSettings {
  const value = raw && typeof raw === 'object' ? (raw as Partial<TicketCardSettings>) : undefined;

  return {
    backgroundImageUrl:
      typeof value?.backgroundImageUrl === 'string' && value.backgroundImageUrl.trim().length > 0
        ? value.backgroundImageUrl
        : null,
    headerImageUrl:
      typeof value?.headerImageUrl === 'string' && value.headerImageUrl.trim().length > 0
        ? value.headerImageUrl
        : null,
    accentColor: parseHexColor(value?.accentColor, DEFAULT_TICKET_CARD_SETTINGS.accentColor),
    showHeaderText:
      typeof value?.showHeaderText === 'boolean'
        ? value.showHeaderText
        : DEFAULT_TICKET_CARD_SETTINGS.showHeaderText,
  };
}

export async function getTicketCardSettings(eventId: string): Promise<TicketCardSettings> {
  const rows = await db
    .select({ settings: eventSettings.settings })
    .from(eventSettings)
    .where(eq(eventSettings.eventId, eventId))
    .limit(1);
  const settings = rows[0]?.settings ?? {};

  return parseTicketCardSettings((settings as StoredSettings).ticketCard);
}
