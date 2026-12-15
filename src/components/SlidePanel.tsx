"use client";

import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import { ChevronLeftIcon, CloseIcon } from "@/components/icons";

export interface SubView {
  /** Identifies the sub-view; focus moves to its back button when this changes. */
  key: string;
  title: string;
  content: ReactNode;
}

interface Props {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** aria-label for the close button, e.g. "Close menu". */
  closeLabel: string;
  /** Focused again when the panel closes (the button that opened it). */
  returnFocusRef: RefObject<HTMLElement | null>;
  /** A second level that slides in on top, with a back button. */
  sub?: SubView | null;
  onBack?: () => void;
  size?: "sm" | "md";
  /** A back button before the main title, for a main view one level down (e.g. a trip, back to the list). */
  back?: { label: string; onClick: () => void };
  backButtonRef?: RefObject<HTMLButtonElement | null>;
  /** Changing it starts the main view fresh, scrolled to the top. */
  mainKey?: string;
  children: ReactNode;
}

/*
 * The app's slide-in panel: from the right on desktop, full screen on phones.
 * Built on <dialog> + showModal(): the page behind is inert and Esc closes it natively.
 * Used by the app menu and the trip focus view.
 */
export function SlidePanel({ open, onClose, title, closeLabel, returnFocusRef, sub, onBack, size = "sm", back, backButtonRef, mainKey, children }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const subCloseRef = useRef<HTMLButtonElement>(null);
  const subTrigger = useRef<HTMLElement | null>(null);
  /** Set while opening straight into a sub-view, so the sub-view effect leaves focus on its close button. */
  const openedIntoSub = useRef(false);
  const titleId = useId();
  const subTitleId = useId();

  // Keep the last sub-view rendered while it slides back out, and give each opening a new
  // generation so its content mounts fresh (no stale form state from the previous visit).
  const [shown, setShown] = useState<{ sub: SubView; gen: number; open: boolean } | null>(null);
  if (sub && (!shown?.open || shown.sub.key !== sub.key)) setShown({ sub, gen: (shown?.gen ?? 0) + 1, open: true });
  else if (!sub && shown?.open) setShown({ ...shown, open: false });
  const shownSub = sub ?? shown?.sub ?? null;
  const subKey = sub?.key ?? null;
  const subKeyRef = useRef(subKey);
  useEffect(() => {
    subKeyRef.current = subKey;
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // Focus the close button of the view that's showing (the main view is inert under a sub-view).
      openedIntoSub.current = !!subKeyRef.current;
      (openedIntoSub.current ? subCloseRef : closeRef).current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Focus the back button when a sub-view opens; return to what opened it when it closes.
  useEffect(() => {
    if (!dialogRef.current?.open) return;
    if (openedIntoSub.current) {
      openedIntoSub.current = false;
      return;
    }
    if (subKey) {
      if (!dialogRef.current.querySelector("[data-sub]")?.contains(document.activeElement))
        subTrigger.current = document.activeElement as HTMLElement | null;
      backRef.current?.focus();
    } else {
      const t = subTrigger.current;
      (t?.isConnected && dialogRef.current.contains(t) ? t : closeRef.current)?.focus();
      subTrigger.current = null;
    }
  }, [subKey]);

  function onBackdropClick(e: MouseEvent<HTMLDialogElement>) {
    if (e.target !== e.currentTarget) return;
    const r = e.currentTarget.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) e.currentTarget.close();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className={`slide-panel ${size === "md" ? "slide-panel-md" : ""}`}
      // Every way of closing (close button, backdrop, Esc) ends up here.
      onClose={() => {
        onClose();
        returnFocusRef.current?.focus();
      }}
      onClick={onBackdropClick}
    >
      <div className="relative h-full overflow-hidden">
        <div className="absolute inset-0 flex flex-col" inert={!!sub}>
          <header className={`flex items-center gap-1 py-3 pr-2 ${back ? "pl-2" : "pl-4"}`}>
            {back && (
              <button ref={backButtonRef} type="button" className="icon-btn" aria-label={back.label} onClick={back.onClick}>
                <ChevronLeftIcon />
              </button>
            )}
            <h2 id={titleId} className="min-w-0 flex-1 truncate font-display text-xl font-bold">
              {title}
            </h2>
            <button
              ref={closeRef}
              type="button"
              className="icon-btn"
              aria-label={closeLabel}
              onClick={() => dialogRef.current?.close()}
            >
              <CloseIcon />
            </button>
          </header>
          <div key={mainKey} className="flex-1 overflow-y-auto px-2 pb-6">
            {children}
          </div>
        </div>

        <section
          data-sub
          className={`slide-subpanel absolute inset-0 flex flex-col bg-bg ${sub ? "translate-x-0" : "translate-x-full"}`}
          inert={!sub}
          aria-labelledby={subTitleId}
        >
          <header className="flex items-center gap-1 px-2 py-3">
            <button ref={backRef} type="button" className="icon-btn" aria-label="Back" onClick={onBack}>
              <ChevronLeftIcon />
            </button>
            <h3 id={subTitleId} className="min-w-0 flex-1 truncate font-display text-xl font-bold">
              {shownSub?.title}
            </h3>
            {/* Every level can close the whole drawer; Back goes up one level. */}
            <button ref={subCloseRef} type="button" className="icon-btn" aria-label={closeLabel} onClick={() => dialogRef.current?.close()}>
              <CloseIcon />
            </button>
          </header>
          <div key={shown?.gen ?? 0} className="flex-1 overflow-y-auto px-2 pb-6">
            {shownSub?.content}
          </div>
        </section>
      </div>
    </dialog>
  );
}
