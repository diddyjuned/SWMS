"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "./utils";

export interface TabItem {
  id: string;
  label: ReactNode;
  content: ReactNode;
  disabled?: boolean;
}

export interface TabsProps {
  tabs: TabItem[];
  defaultValue?: string;
  className?: string;
  onChange?: (id: string) => void;
}

export default function Tabs({
  tabs,
  defaultValue,
  className,
  onChange,
}: TabsProps) {
  const baseId = useId().replace(/:/g, "");
  const [activeId, setActiveId] = useState(
    () =>
      tabs.find((tab) => tab.id === defaultValue && !tab.disabled)?.id ??
      tabs.find((tab) => !tab.disabled)?.id ??
      tabs[0]?.id ??
      "",
  );
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  function selectTab(index: number) {
    const tab = tabs[index];
    if (!tab || tab.disabled) return;
    setActiveId(tab.id);
    onChange?.(tab.id);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const enabledIndexes = tabs
      .map((tab, index) => (tab.disabled ? -1 : index))
      .filter((index) => index >= 0);
    if (enabledIndexes.length === 0) return;
    const currentIndex = tabs.findIndex((tab) => tab.id === activeId);
    let nextIndex: number | undefined;

    if (event.key === "ArrowRight") {
      nextIndex =
        enabledIndexes.find((index) => index > currentIndex) ??
        enabledIndexes[0];
    } else if (event.key === "ArrowLeft") {
      nextIndex =
        [...enabledIndexes].reverse().find((index) => index < currentIndex) ??
        enabledIndexes[enabledIndexes.length - 1];
    } else if (event.key === "Home") {
      nextIndex = enabledIndexes[0];
    } else if (event.key === "End") {
      nextIndex = enabledIndexes[enabledIndexes.length - 1];
    }
    if (nextIndex !== undefined) {
      event.preventDefault();
      selectTab(nextIndex);
      tabRefs.current[nextIndex]?.focus();
    }
  }

  const activeTab = tabs.find((tab) => tab.id === activeId);

  return (
    <div className={className}>
      <div
        role="tablist"
        aria-label="Tab"
        onKeyDown={onKeyDown}
        className="flex gap-1 overflow-x-auto border-b border-border"
      >
        {tabs.map((tab, index) => {
          const selected = tab.id === activeId;
          return (
            <button
              key={tab.id}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${tab.id}`}
              disabled={tab.disabled}
              onClick={() => selectTab(index)}
              className={cn(
                "min-h-11 shrink-0 border-b-2 px-4 text-sm font-medium whitespace-nowrap",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                "disabled:cursor-not-allowed disabled:opacity-50",
                selected
                  ? "border-accent text-accent"
                  : "border-transparent text-secondary hover:text-foreground dark:text-slate-400",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {activeTab ? (
        <div
          key={activeTab.id}
          role="tabpanel"
          id={`${baseId}-panel-${activeTab.id}`}
          aria-labelledby={`${baseId}-tab-${activeTab.id}`}
          className="pt-4"
        >
          {activeTab.content}
        </div>
      ) : null}
    </div>
  );
}
