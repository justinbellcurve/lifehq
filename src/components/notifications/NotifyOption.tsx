"use client";

import { useId } from "react";

/**
 * One notification option in a widget's Notifications section: the main switch, and under it the push
 * choice (stored for the future push job; nothing is sent yet, which it says). Push is on by default
 * but changes nothing while the option is off, so it's disabled then.
 */
export function NotifyOption({
  label,
  help,
  on,
  push,
  onChange,
  onPush,
  testId,
}: {
  label: string;
  help: string;
  on: boolean;
  push: boolean;
  onChange: (on: boolean) => void;
  onPush: (push: boolean) => void;
  testId?: string;
}) {
  const id = useId();
  return (
    <div className="grid gap-1" data-notify-option={testId}>
      <label className="flex min-h-11 cursor-pointer items-start gap-3">
        <input type="checkbox" className="mt-1 size-4 shrink-0 accent-accent" checked={on} aria-describedby={`${id}-help`} onChange={(e) => onChange(e.target.checked)} />
        <span className="grid gap-0.5">
          <span className="font-medium">{label}</span>
          <span id={`${id}-help`} className="text-sm text-muted">
            {help}
          </span>
        </span>
      </label>
      <label className={`ml-7 flex min-h-11 items-start gap-3 ${on ? "cursor-pointer" : "cursor-not-allowed opacity-60"}`}>
        <input
          type="checkbox"
          className="mt-1 size-4 shrink-0 accent-accent"
          checked={push}
          disabled={!on}
          aria-describedby={`${id}-push`}
          onChange={(e) => onPush(e.target.checked)}
          data-push
        />
        <span className="grid gap-0.5">
          <span className="font-medium">Also as a push notification</span>
          <span id={`${id}-push`} className="text-sm text-muted">
            Push isn&apos;t sent yet; this choice is kept for when it is.
          </span>
        </span>
      </label>
    </div>
  );
}
