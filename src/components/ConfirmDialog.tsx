"use client";

import { useEffect, useId, useRef } from "react";

interface Props {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * In-app confirmation for destructive actions (never window.confirm). A modal <dialog>: it stacks
 * above an open SlidePanel, Esc and the backdrop cancel, and Cancel has focus so Return is safe.
 * A sheet from the bottom on phones, a centred card from sm up.
 */
export function ConfirmDialog({ open, title, body, confirmLabel, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const confirmed = useRef(false);
  const titleId = useId();
  const bodyId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      returnTo.current = document.activeElement as HTMLElement | null;
      confirmed.current = false;
      d.showModal();
      cancelRef.current?.focus();
    } else if (!open && d.open) {
      d.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      className="confirm-dialog"
      onClose={() => {
        if (confirmed.current) return onConfirm();
        onCancel();
        if (returnTo.current?.isConnected) returnTo.current.focus();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close(); // backdrop
      }}
    >
      <div className="grid gap-3 p-5">
        <h2 id={titleId} className="font-display text-lg font-bold text-balance">
          {title}
        </h2>
        <p id={bodyId} className="text-sm text-muted">
          {body}
        </p>
        <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button ref={cancelRef} type="button" className="btn min-h-11" onClick={() => ref.current?.close()}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-danger min-h-11"
            onClick={() => {
              confirmed.current = true;
              ref.current?.close();
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
