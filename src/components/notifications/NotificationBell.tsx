"use client";

import { useRef, useState } from "react";
import { BellIcon, ChevronRightIcon } from "@/components/icons";
import { openMenuAt } from "@/components/menu/menuNav";
import { SlidePanel } from "@/components/SlidePanel";
import { Toast } from "@/components/Toast";
import { openNotice, useCanOpen, useInbox } from "@/lib/notify";
import { badgeText, groupByDay, noticeTime, readIds, type ShownNotice } from "@/lib/notifyModel";
import { useNow } from "@/lib/useNow";
import { movableWidgets, widgetById } from "@/widgets/registry";

/**
 * The notification centre: a bell in the header (beside the theme toggle) with the unread count, and
 * a panel listing the last 30 days, newest first. Widgets add to it with `notify()`; read state is
 * synced (notifications:inbox). Opening one marks it read and opens its item (the widget registers how,
 * `registerNoticeOpener`); "Notification settings" goes to a widget's Notifications section.
 */
export function NotificationBell() {
  const inbox = useInbox();
  const now = useNow();
  const [open, setOpen] = useState(false);
  const [cleared, setCleared] = useState<ShownNotice[] | null>(null);
  const bell = useRef<HTMLButtonElement>(null);
  const canOpen = useCanOpen();
  const t = now?.getTime() ?? 0;
  const { today, earlier } = groupByDay(inbox.list, t);
  const read = readIds(inbox.list);
  const withOptions = movableWidgets.filter((w) => w.Notifications);

  // Leave the centre first (one panel at a time), then open what was asked; focus comes back to the bell.
  const then = (go: () => void) => {
    setOpen(false);
    setTimeout(go, 0);
  };

  const row = (n: ShownNotice) => {
    const w = widgetById.get(n.widget);
    const Icon = w?.Icon ?? BellIcon;
    const openable = canOpen(n.link);
    return (
      <li key={n.id} className="flex items-start gap-3 rounded-xl px-2 py-2.5" data-notice={n.id} data-unread={n.read ? undefined : ""}>
        <span className="relative mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-sunk text-muted">
          <Icon width={18} height={18} aria-hidden="true" />
          {!n.read && <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full border-2 border-surface bg-accent" aria-hidden="true" />}
        </span>
        <div className="grid min-w-0 flex-1 gap-0.5">
          <p className={n.read ? "font-medium" : "font-bold"}>
            {!n.read && <span className="sr-only">Unread: </span>}
            {n.title}
          </p>
          <p className="text-sm text-muted">{n.text}</p>
          <p className="text-xs text-muted">
            {w?.title ? `${w.title} · ` : ""}
            <time dateTime={new Date(n.time).toISOString()}>{noticeTime(n.time, t)}</time>
          </p>
          <div className="-ml-2 flex flex-wrap items-center gap-x-1">
            {openable && (
              <button
                type="button"
                className="btn-ghost min-h-11 font-medium text-accent"
                aria-label={`Open: ${n.title}`}
                onClick={() => {
                  inbox.markRead([n.id], true);
                  then(() => openNotice(n.link!, bell.current));
                }}
              >
                Open
              </button>
            )}
            <button type="button" className="btn-ghost min-h-11" aria-label={`${n.read ? "Mark as unread" : "Mark as read"}: ${n.title}`} onClick={() => inbox.markRead([n.id], !n.read)}>
              {n.read ? "Mark as unread" : "Mark as read"}
            </button>
          </div>
        </div>
      </li>
    );
  };

  const group = (label: string, list: ShownNotice[]) =>
    list.length > 0 && (
      <section aria-label={label} className="grid gap-1">
        <h3 className="label px-2">{label}</h3>
        <ul className="grid gap-1">{list.map(row)}</ul>
      </section>
    );

  const badge = badgeText(inbox.unread);
  return (
    <>
      <button
        ref={bell}
        type="button"
        className="icon-btn relative"
        aria-label={inbox.unread ? `Notifications, ${inbox.unread} unread` : "Notifications"}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        data-bell
      >
        <BellIcon />
        {badge && (
          <span
            className="absolute top-1 right-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 font-mono text-[0.6875rem] leading-none font-bold text-accent-ink tabular-nums"
            aria-hidden="true"
            data-bell-badge
          >
            {badge}
          </span>
        )}
      </button>
      <SlidePanel open={open} onClose={() => setOpen(false)} title="Notifications" closeLabel="Close notifications" returnFocusRef={bell}>
        <div className="grid gap-5 px-2 pb-4" data-notification-centre>
          {inbox.list.length > 0 ? (
            <>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn min-h-11" disabled={!inbox.unread} onClick={() => inbox.markRead(inbox.list.filter((n) => !n.read).map((n) => n.id), true)}>
                  Mark all as read
                </button>
                <button type="button" className="btn min-h-11" disabled={!read.length} onClick={() => setCleared(inbox.clear(read))}>
                  Clear read
                </button>
              </div>
              {group("Today", today)}
              {group("Earlier", earlier)}
            </>
          ) : (
            <div className="grid gap-1 px-2 py-6 text-center" data-notices-empty>
              <BellIcon className="mx-auto mb-1 text-muted" aria-hidden="true" />
              <p className="font-semibold">No notifications</p>
              <p className="text-sm text-muted">Alerts you&apos;ve turned on show up here for 30 days.</p>
            </div>
          )}
          {withOptions.length > 0 && (
            <section aria-labelledby="notification-settings" className="grid gap-1 border-t border-line pt-4">
              <h3 id="notification-settings" className="label px-2">
                Notification settings
              </h3>
              <ul className="grid gap-1">
                {withOptions.map((w) => (
                  <li key={w.id}>
                    <button type="button" className="menu-row" onClick={() => then(() => openMenuAt("widgets", bell.current, { id: w.id, section: "notifications" }))} data-notify-settings={w.id}>
                      <w.Icon className="shrink-0 text-muted" aria-hidden="true" />
                      <span className="flex-1 font-medium">{w.title}</span>
                      <ChevronRightIcon className="shrink-0 text-muted" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        {cleared && (
          <Toast
            id={`cleared:${cleared.map((n) => n.id).join()}`}
            message={cleared.length === 1 ? "Cleared 1 notification" : `Cleared ${cleared.length} notifications`}
            actionLabel="Undo"
            onAction={() => {
              inbox.restore(cleared);
              setCleared(null);
            }}
            onDismiss={() => setCleared(null)}
          />
        )}
      </SlidePanel>
    </>
  );
}
