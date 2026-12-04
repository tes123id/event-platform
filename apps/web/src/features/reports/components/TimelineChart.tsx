import type { ReportTimelinePoint } from '@event-platform/shared';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Card } from '../../../components/ui/Card';
import { BarChart3 } from 'lucide-react';

interface TimelineChartProps {
  title: string;
  description: string;
  points: ReportTimelinePoint[];
  label?: string;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
  }).format(new Date(`${value}T00:00:00Z`));
}

export function TimelineChart({
  title,
  description,
  points,
  label = 'registrasi',
}: TimelineChartProps) {
  const max = Math.max(...points.map((point) => point.registrations), 1);
  const total = points.reduce((sum, point) => sum + point.registrations, 0);
  const labelStep = Math.max(Math.ceil(points.length / 8), 1);

  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <p className="mt-1 text-sm text-slate-500">{description}</p>
        </div>
        <p className="text-xs font-medium text-slate-500">
          {total} {label} · {points.length} hari
        </p>
      </div>

      {points.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="Belum ada data"
          description={`Grafik ${label} akan tampil setelah ada aktivitas pada periode ini.`}
          className="mt-5 py-10"
        />
      ) : (
        <div
          className="mt-6 flex h-48 items-end gap-1.5"
          role="img"
          aria-label={`Grafik ${label}: ${total} total dalam ${points.length} hari`}
        >
          {points.map((point, index) => (
            <div
              key={point.date}
              className="group flex h-full min-w-0 flex-1 flex-col justify-end"
              title={`${formatDate(point.date)}: ${point.registrations} ${label}`}
            >
              <div
                className="relative rounded-t-md bg-brand-500/80 transition-colors group-hover:bg-brand-600"
                style={{
                  height: `${Math.max((point.registrations / max) * 100, point.registrations > 0 ? 4 : 1)}%`,
                }}
              />
              {index % labelStep === 0 || index === points.length - 1 ? (
                <span className="mt-2 hidden truncate text-[10px] text-slate-400 sm:block">
                  {formatDate(point.date)}
                </span>
              ) : (
                <span className="mt-2 hidden text-[10px] text-slate-400 sm:block">&nbsp;</span>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
