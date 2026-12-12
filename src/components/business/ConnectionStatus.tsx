"use client";

import { useEffect, useState } from "react";
import StatusIndicator from "@/components/ui/StatusIndicator";

export interface ConnectionStatusProps {
  /** Bila diberikan, status dikendalikan parent (mis. SyncStatusBar). */
  online?: boolean;
  syncing?: boolean;
}

export default function ConnectionStatus({
  online: controlledOnline,
  syncing = false,
}: ConnectionStatusProps) {
  const [internalOnline, setInternalOnline] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setInternalOnline(navigator.onLine);
    }, 0);
    const goOnline = () => setInternalOnline(true);
    const goOffline = () => setInternalOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  const online = controlledOnline ?? internalOnline;

  if (syncing) {
    return <StatusIndicator status="syncing" label="Menyinkronkan" />;
  }
  return (
    <StatusIndicator status={online ? "online" : "offline"} />
  );
}
