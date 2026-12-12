export interface TimelineEvent {
  id: string;
  label: string;
  detail: string | null;
  waktuLabel: string;
}

export default function RequestTimeline({
  events,
}: {
  events: TimelineEvent[];
}) {
  if (events.length === 0) {
    return (
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Belum ada riwayat status.
      </p>
    );
  }

  return (
    <ol className="flex flex-col gap-4 border-l-2 border-slate-200 pl-5 dark:border-slate-800">
      {events.map((event) => (
        <li key={event.id} className="relative">
          <span
            aria-hidden="true"
            className="absolute top-1.5 -left-[27px] h-3 w-3 rounded-full bg-slate-900 dark:bg-slate-100"
          />
          <p className="font-semibold text-slate-900 dark:text-slate-50">
            {event.label}
          </p>
          {event.detail ? (
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {event.detail}
            </p>
          ) : null}
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {event.waktuLabel}
          </p>
        </li>
      ))}
    </ol>
  );
}
