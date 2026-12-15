"use client";

import { useState } from "react";
import { PlusIcon } from "@/components/icons";
import { Toast } from "@/components/Toast";
import { movableWidgets } from "@/widgets/registry";
import type { WidgetDefinition } from "@/widgets/types";
import { useDashboardLayout } from "./useDashboardLayout";

function Row({ widget, children }: { widget: WidgetDefinition; children: React.ReactNode }) {
  const { Icon, title, description, onPhone } = widget;
  return (
    <li className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5">
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-sunk text-ink">
        <Icon />
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="font-medium">{title}</span>
          {!onPhone && <span className="rounded-full bg-sunk px-2 py-0.5 text-xs font-medium text-muted">Desktop only</span>}
        </span>
        <span className="text-sm text-muted">{description}</span>
      </span>
      {children}
    </li>
  );
}

/** Add widget: the widgets not on the dashboard. Each one added goes at the end. */
export function AddWidgetList() {
  const layout = useDashboardLayout();
  const [added, setAdded] = useState<string | null>(null);
  const off = movableWidgets.filter((w) => layout.hidden.includes(w.id));
  return (
    <div className="grid gap-3 px-2 pb-4">
      {off.length ? (
        <ul className="grid gap-2" aria-label="Widgets you can add">
          {off.map((w) => (
            <Row key={w.id} widget={w}>
              <button
                type="button"
                className="btn inline-flex shrink-0 items-center gap-1 font-medium"
                aria-label={`Add ${w.title}`}
                onClick={() => {
                  layout.add(w.id);
                  setAdded(w.title);
                }}
              >
                <PlusIcon width={18} height={18} /> Add
              </button>
            </Row>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl bg-sunk px-4 py-3 text-sm">Every widget is on your dashboard. Remove one in edit mode to add it back here later.</p>
      )}
      <p role="status" className="px-1 text-sm text-muted">
        {added ? `Added ${added} to the end of your dashboard.` : ""}
      </p>
    </div>
  );
}

/** Shown next to "Widgets" in the menu. */
export function WidgetsValue() {
  const { shown } = useDashboardLayout();
  return (
    <>
      {shown.length} of {movableWidgets.length}
    </>
  );
}

/** Menu > Widgets: every widget with an on/off switch, plus Reset to default (with Undo). */
export function WidgetSettings() {
  const layout = useDashboardLayout();
  const [undo, setUndo] = useState<{ order: string[]; hidden: string[] } | null>(null);
  const isDefault = layout.hidden.length === 0 && layout.order.every((id, i) => id === movableWidgets[i]?.id);
  return (
    <div className="grid gap-4 pb-4">
      <p className="px-1 text-sm text-muted">Turning a widget off only hides it. Its data stays, ready for when you add it back.</p>
      <ul className="grid gap-2" aria-label="Widgets">
        {movableWidgets.map((w) => {
          const on = !layout.hidden.includes(w.id);
          return (
            <Row key={w.id} widget={w}>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={`Show ${w.title} on the dashboard`}
                className="relative h-7 w-12 shrink-0 rounded-full border border-line bg-sunk transition-colors aria-checked:border-accent aria-checked:bg-accent motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                onClick={() => (on ? layout.remove(w.id) : layout.add(w.id))}
              >
                <span
                  className={`absolute top-0.5 left-0.5 size-5.5 rounded-full bg-surface shadow transition-transform motion-reduce:transition-none ${on ? "translate-x-5" : ""}`}
                  aria-hidden="true"
                />
              </button>
            </Row>
          );
        })}
      </ul>
      <button
        type="button"
        className="btn justify-self-start font-medium"
        disabled={isDefault}
        onClick={() => {
          setUndo({ order: layout.order, hidden: layout.hidden });
          layout.reset();
        }}
      >
        Reset to default
      </button>
      {undo && (
        <Toast
          id="reset"
          message="Dashboard reset to the default layout"
          actionLabel="Undo"
          onAction={() => {
            layout.save(undo);
            setUndo(null);
          }}
          onDismiss={() => setUndo(null)}
        />
      )}
    </div>
  );
}
