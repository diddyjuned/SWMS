import EmptyState from "@/components/ui/EmptyState";

export interface AuditTimelineEvent {
  id: string;
  label: string;
  detail: string | null;
  waktuLabel: string;
}

export default function AuditTimeline({
  events,
}: {
  events: AuditTimelineEvent[];
}) {
  if (events.length === 0) {
    return <EmptyState title="Belum ada riwayat" />;
  }

  return (
    <ol className="flex flex-col gap-4 border-l-2 border-border pl-5">
      {events.map((event) => (
        <li key={event.id} className="relative">
          <span
            aria-hidden="true"
            className="absolute top-1.5 -left-[27px] h-3 w-3 rounded-full bg-primary dark:bg-slate-100"
          />
          <p className="font-semibold text-foreground">{event.label}</p>
          {event.detail ? (
            <p className="text-sm text-secondary dark:text-slate-300">
              {event.detail}
            </p>
          ) : null}
          <p className="text-xs text-secondary dark:text-slate-400">
            {event.waktuLabel}
          </p>
        </li>
      ))}
    </ol>
  );
}
