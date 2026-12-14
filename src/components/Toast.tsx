"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface Props {
  /** Changing the id restarts the toast (e.g. a second delete while one is showing). */
  id: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
  /** Milliseconds; the timer pauses while the pointer or focus is on the toast. */
  duration?: number;
}

/** A brief message at the bottom of the screen with an optional action (e.g. Undo). */
export function Toast({ id, message, actionLabel, onAction, onDismiss, duration = 5000 }: Props) {
  const [paused, setPaused] = useState(false);
  const left = useRef(duration);
  const dismiss = useRef(onDismiss);
  useEffect(() => {
    dismiss.current = onDismiss;
  });

  useEffect(() => {
    left.current = duration;
  }, [id, duration]);

  useEffect(() => {
    if (paused) return;
    const started = Date.now();
    const t = setTimeout(() => dismiss.current(), left.current);
    return () => {
      clearTimeout(t);
      left.current = Math.max(1500, left.current - (Date.now() - started));
    };
  }, [paused, id]);

  return createPortal(
    <div className="toast-wrap">
      <div
        role="status"
        className="toast"
        onPointerEnter={() => setPaused(true)}
        onPointerLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setPaused(false);
        }}
      >
        <span className="min-w-0 flex-1">{message}</span>
        {actionLabel && onAction && (
          <button type="button" className="toast-action" onClick={onAction}>
            {actionLabel}
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
