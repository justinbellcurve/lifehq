"use client";

import { useEffect, useId, useState } from "react";
import { BellIcon, ChevronDownIcon, ChevronRightIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { useMenuNav } from "@/components/menu/menuNav";
import { scrollIntoPanel, type SubView } from "@/components/SlidePanel";
import { Toast } from "@/components/Toast";
import { allAre, setAll, type CollapseChoices } from "@/lib/collapse";
import type { SavedLayout } from "@/lib/dashboard";
import { useNow } from "@/lib/useNow";
import { deviceDay } from "@/widgets/checkin/useCheckins";
import { movableWidgets, widgetById } from "@/widgets/registry";
import type { WidgetDefinition } from "@/widgets/types";
import { useAutoCollapses, useCollapseChoices, useIsNarrow } from "./useCollapse";
import { useDashboardLayout } from "./useDashboardLayout";

/** Add widget: the widgets not on the dashboard. Each one added goes at the end. */
export function AddWidgetList() {
  const layout = useDashboardLayout();
  const [added, setAdded] = useState<string | null>(null);
  const off = movableWidgets.filter((w) => layout.hidden.includes(w.id));
  return (
    <div className="grid gap-3 px-2 pb-4">
      {off.length ? (
        <ul className="grid gap-2" aria-label="Widgets you can add">
          {off.map(({ id, Icon, title, description }) => (
            <li key={id} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-sunk text-ink">
                <Icon />
              </span>
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="font-medium">{title}</span>
                <span className="text-sm text-muted">{description}</span>
              </span>
              <button
                type="button"
                className="btn inline-flex shrink-0 items-center gap-1 font-medium"
                aria-label={`Add ${title}`}
                onClick={() => {
                  layout.add(id);
                  setAdded(title);
                }}
              >
                <PlusIcon width={18} height={18} /> Add
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl bg-sunk px-4 py-3 text-sm">Every widget is on your dashboard. Remove one to add it back here later.</p>
      )}
      <p role="status" className="px-1 text-sm text-muted">
        {added ? `Added ${added} to the end of your dashboard.` : ""}
      </p>
    </div>
  );
}

/** Shown next to "Widget settings" in the menu. */
export function WidgetsValue() {
  const { shown } = useDashboardLayout();
  return (
    <>
      {shown.length} of {movableWidgets.length}
    </>
  );
}

const pill = "rounded-full bg-sunk px-2 py-0.5 text-xs font-medium text-muted";

// A widget removed from its settings view: the list underneath offers Undo (the view itself closes).
type Removed = { widget: WidgetDefinition; before: SavedLayout };
const removedListeners = new Set<(r: Removed) => void>();

/**
 * One widget's settings as a menu level (from the Widget settings list, or straight from the widget's
 * pencil via `openMenuAt("widgets", el, { id, section })`); null for an unknown widget.
 */
export function widgetSettingsView(id: string, section?: string): SubView | null {
  const w = widgetById.get(id);
  if (!w || w.fixed) return null;
  return { key: `widget:${w.id}`, title: w.title, content: <WidgetDetail id={w.id} section={section} /> };
}

/**
 * Phones (below 768 px) only: Expand all / Collapse all, for every widget the phone shows (not the
 * greeting or those hidden on mobile). Each sets the same per-device choice as the chevron, made today
 * (so it also overrides the check-in's own rule for today); a toast offers Undo, which puts back the
 * earlier choices exactly. The one that would change nothing is disabled.
 */
function CollapseAll({ ids }: { ids: string[] }) {
  const narrow = useIsNarrow();
  const now = useNow();
  const [choices, , replace] = useCollapseChoices();
  const autos = useAutoCollapses();
  const [undo, setUndo] = useState<{ before: CollapseChoices; collapsed: boolean; key: number } | null>(null);
  if (!narrow || !now || !ids.length) return null;
  const today = deviceDay(now);
  const apply = (collapsed: boolean) => {
    setUndo((u) => ({ before: choices, collapsed, key: (u?.key ?? 0) + 1 }));
    replace((cur) => setAll(cur, ids, collapsed, today));
  };
  return (
    <div className="flex flex-wrap gap-2 px-1" data-collapse-all>
      <button type="button" className="btn inline-flex min-h-11 items-center gap-1.5 font-medium" disabled={allAre(choices, ids, today, autos, false)} onClick={() => apply(false)} data-expand-all>
        <ChevronDownIcon width={18} height={18} aria-hidden="true" /> Expand all
      </button>
      <button type="button" className="btn inline-flex min-h-11 items-center gap-1.5 font-medium" disabled={allAre(choices, ids, today, autos, true)} onClick={() => apply(true)} data-collapse-all-button>
        <ChevronDownIcon width={18} height={18} className="rotate-180" aria-hidden="true" /> Collapse all
      </button>
      {undo && (
        <Toast
          id={`collapse-all-${undo.key}`}
          message={undo.collapsed ? "All widgets collapsed" : "All widgets expanded"}
          actionLabel="Undo"
          onAction={() => {
            replace(undo.before);
            setUndo(null);
          }}
          onDismiss={() => setUndo(null)}
        />
      )}
    </div>
  );
}

/**
 * Menu > Widget settings: on phones, Expand all / Collapse all; the widgets on the dashboard, in its
 * order; each opens its settings. Then Add widget and Reset to default (with Undo).
 */
export function WidgetSettings() {
  const layout = useDashboardLayout();
  const nav = useMenuNav();
  const [undoReset, setUndoReset] = useState<SavedLayout | null>(null);
  const [removed, setRemoved] = useState<Removed | null>(null);
  useEffect(() => {
    removedListeners.add(setRemoved);
    return () => void removedListeners.delete(setRemoved);
  }, []);
  const isDefault =
    layout.hidden.length === 0 &&
    layout.phoneHidden.length === 0 &&
    Object.keys(layout.widths).length === 0 &&
    layout.order.every((id, i) => id === movableWidgets[i]?.id);
  const onDashboard = layout.shown.map((id) => widgetById.get(id)!);

  return (
    <div className="grid gap-4 pb-4">
      <CollapseAll ids={onDashboard.filter((w) => !layout.phoneHidden.includes(w.id)).map((w) => w.id)} />
      {onDashboard.length ? (
        <ul className="grid gap-1" aria-label="Widgets on your dashboard">
          {onDashboard.map((w) => (
            <li key={w.id}>
              <button
                type="button"
                className="menu-row"
                onClick={() => {
                  const view = widgetSettingsView(w.id);
                  if (view) nav.push(view);
                }}
              >
                <w.Icon className="shrink-0 text-muted" />
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-medium">{w.title}</span>
                  {layout.phoneHidden.includes(w.id) && <span className={pill}>Hidden on mobile</span>}
                </span>
                <ChevronRightIcon className="shrink-0 text-muted" width={18} height={18} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mx-1 rounded-xl bg-sunk px-4 py-3 text-sm">No widgets on your dashboard. Add one to bring it back; its data is still there.</p>
      )}

      <div className="flex flex-wrap gap-2 px-1">
        <button
          type="button"
          className="btn inline-flex items-center gap-1.5 font-medium"
          onClick={() => nav.push({ key: "add", title: "Add widget", content: <AddWidgetList /> })}
        >
          <PlusIcon width={18} height={18} /> Add widget
        </button>
        <button
          type="button"
          className="btn font-medium"
          disabled={isDefault}
          onClick={() => {
            setUndoReset(layout.snapshot());
            layout.reset();
          }}
        >
          Reset to default
        </button>
      </div>

      {undoReset && (
        <Toast
          id="reset"
          message="Dashboard reset to the default layout"
          actionLabel="Undo"
          onAction={() => {
            layout.save(undoReset);
            setUndoReset(null);
          }}
          onDismiss={() => setUndoReset(null)}
        />
      )}
      {removed && (
        <Toast
          id={removed.widget.id}
          message={`Removed ${removed.widget.title}`}
          actionLabel="Undo"
          onAction={() => {
            layout.save(removed.before);
            setRemoved(null);
          }}
          onDismiss={() => setRemoved(null)}
        />
      )}
    </div>
  );
}

/**
 * One widget's settings (Menu > Widget settings > Weather). Every widget gets these: its own
 * `Settings` from the registry (if any), Hide on mobile, and Remove widget. Removing only takes it
 * off the dashboard; its data stays.
 */
function WidgetDetail({ id, section }: { id: string; section?: string }) {
  const layout = useDashboardLayout();
  const nav = useMenuNav();
  const helpId = useId();
  const notifyId = useId();
  const w = widgetById.get(id);
  // From the notification centre: straight to this widget's Notifications section.
  useEffect(() => {
    if (section === "notifications") requestAnimationFrame(() => scrollIntoPanel(document.getElementById(notifyId)));
  }, [section, notifyId]);
  if (!w) return null;
  const { Settings, Notifications, title } = w;

  return (
    <div className="grid gap-6 px-2 pb-4">
      {Settings && <Settings section={section} />}
      {Notifications && (
        <section className={`grid scroll-mt-2 gap-3 ${Settings ? "border-t border-line pt-6" : ""}`} aria-labelledby={notifyId} data-notifications-section>
          <h3 id={notifyId} className="flex items-center gap-2 font-display text-xl font-bold">
            <BellIcon width={20} height={20} className="text-muted" aria-hidden="true" /> Notifications
          </h3>
          <Notifications />
        </section>
      )}
      <div className={`grid gap-6 ${Settings || Notifications ? "border-t border-line pt-6" : ""}`}>
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            className="mt-1 size-4 shrink-0 accent-accent"
            checked={layout.phoneHidden.includes(id)}
            aria-describedby={helpId}
            onChange={(e) => layout.setPhoneHidden(id, e.target.checked)}
          />
          <span className="grid gap-0.5">
            <span className="font-medium">Hide on mobile</span>
            <span id={helpId} className="text-sm text-muted">
              Keeps it on desktop, but off your phone&apos;s dashboard.
            </span>
          </span>
        </label>
        <div className="border-t border-line pt-4">
          <button
            type="button"
            className="btn btn-destructive"
            onClick={() => {
              const before = layout.snapshot();
              layout.remove(id);
              removedListeners.forEach((l) => l({ widget: w, before }));
              nav.pop();
            }}
          >
            <TrashIcon width={18} height={18} className="text-warn" /> Remove widget
          </button>
          <p className="mt-2 text-sm text-muted">Takes {title} off your dashboard. Its data stays, ready for when you add it back.</p>
        </div>
      </div>
    </div>
  );
}
