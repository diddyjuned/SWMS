"use client";

import { useState } from "react";
import { enqueueOperation, syncNow } from "@/offline/sync";

export function MarkReadButton({
  userId,
  notificationId,
}: {
  userId: string;
  notificationId: string;
}) {
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <span className="text-sm font-medium text-emerald-700 dark:text-emerald-300">
        Sudah dibaca
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={async () => {
        await enqueueOperation(userId, {
          operationType: "NOTIFICATION_MARK_READ",
          payload: { notification_id: notificationId },
        });
        await syncNow(userId);
        setDone(true);
      }}
      className="min-h-11 rounded-lg bg-slate-900 px-4 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
    >
      Tandai dibaca
    </button>
  );
}

export function MarkAllReadButton({ userId }: { userId: string }) {
  const [done, setDone] = useState(false);

  if (done) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={async () => {
        await enqueueOperation(userId, {
          operationType: "NOTIFICATION_MARK_ALL_READ",
          payload: {},
        });
        await syncNow(userId);
        setDone(true);
      }}
      className="min-h-11 rounded-lg border border-slate-300 px-4 font-medium text-slate-800 dark:border-slate-700 dark:text-slate-100"
    >
      Tandai semua dibaca
    </button>
  );
}
