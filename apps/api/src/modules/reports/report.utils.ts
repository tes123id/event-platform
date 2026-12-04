import type { ReportRange } from '@event-platform/shared';
import { sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

export interface ParsedRange {
  range: ReportRange;
  start: Date | null;
  endExclusive: Date | null;
}

function startOfUtcDay(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function addDays(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function parseReportRange(input: { dateFrom?: string; dateTo?: string }): ParsedRange {
  const dateFrom = input.dateFrom ?? null;
  const dateTo = input.dateTo ?? null;

  return {
    range: { dateFrom, dateTo },
    start: dateFrom ? startOfUtcDay(dateFrom) : null,
    endExclusive: dateTo ? startOfUtcDay(addDays(dateTo, 1)) : null,
  };
}

export function percentage(numerator: number, denominator: number): number {
  if (denominator <= 0) {
    return 0;
  }

  return Math.round((numerator / denominator) * 1000) / 10;
}

export function eventTimeRangeConditions(
  column: AnyPgColumn,
  timezone: string,
  range: ReportRange,
): SQL[] {
  const conditions: SQL[] = [];

  if (range.dateFrom) {
    conditions.push(sql`${column} >= (${range.dateFrom}::date AT TIME ZONE ${timezone})`);
  }

  if (range.dateTo) {
    conditions.push(
      sql`${column} < ((${range.dateTo}::date + interval '1 day') AT TIME ZONE ${timezone})`,
    );
  }

  return conditions;
}

export function eventDateBucket(column: AnyPgColumn, timezone: string): SQL<string> {
  return sql<string>`to_char(${column} AT TIME ZONE ${timezone}, 'YYYY-MM-DD')`;
}

export function toNumber(value: unknown): number {
  return Number(value ?? 0);
}

export function uniqueSortedPoints(
  rows: Array<{ date: string; registrations: number }>,
): Array<{ date: string; registrations: number }> {
  return rows
    .map((row) => ({ date: row.date, registrations: toNumber(row.registrations) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}
