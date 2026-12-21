"use client";

import { useMemo, useSyncExternalStore } from "react";
import { addNotice, clearNotices, hasNotice, INBOX_KEY, listNotices, markRead, restoreNotices, unreadCount, type NewNotice, type NoticeLink, type ShownNotice } from "./notifyModel";
import { readStored, updateStored, useStored } from "./store";
import { useNow } from "./useNow";

/**
 * Add a notification to the centre (any widget). The id makes it once only: adding it again, here or on
 * another device, changes nothing (and a read or cleared one stays so). Call it from an effect or
 * handler, never during render.
 */
export function notify(n: NewNotice) {
  if (hasNotice(readStored(INBOX_KEY), n.id)) return;
  updateStored(INBOX_KEY, (cur) => addNotice(cur, n, Date.now()));
}

/** The centre's list (newest first) and its actions. */
export function useInbox() {
  const [raw] = useStored<unknown>(INBOX_KEY);
  const now = useNow();
  const list = useMemo(() => (now ? listNotices(raw, now.getTime()) : []), [raw, now]);
  return {
    list,
    unread: unreadCount(list),
    markRead: (ids: readonly string[], read = true) => updateStored(INBOX_KEY, (cur) => markRead(cur, ids, read, Date.now())),
    /** Clear some; returns them for Undo. */
    clear: (ids: readonly string[]) => {
      const old = list.filter((n) => ids.includes(n.id));
      updateStored(INBOX_KEY, (cur) => clearNotices(cur, ids, Date.now()));
      return old;
    },
    restore: (old: readonly ShownNotice[]) => updateStored(INBOX_KEY, (cur) => restoreNotices(cur, old, Date.now())),
  };
}

// ---------- opening what a notification is about ----------

type Opener = (target: string | undefined, from: HTMLElement | null) => void;
const openers = new Map<string, Opener[]>();
const listeners = new Set<() => void>();
let version = 0;
const changed = () => {
  version++;
  listeners.forEach((l) => l());
};

/**
 * A widget (or its banner) says it can open its notifications' targets: My teams a team's overview,
 * Birthdays a person. The latest one registered for a widget handles it. Returns the unregister.
 */
export function registerNoticeOpener(widget: string, open: Opener) {
  const list = openers.get(widget) ?? [];
  openers.set(widget, [...list, open]);
  changed();
  return () => {
    openers.set(
      widget,
      (openers.get(widget) ?? []).filter((o) => o !== open),
    );
    changed();
  };
}

/** Open a notification's item; false when nothing can (the widget was removed and has no banner). */
export function openNotice(link: NoticeLink, from: HTMLElement | null): boolean {
  const list = openers.get(link.widget);
  const open = list?.[list.length - 1];
  if (!open) return false;
  open(link.target, from);
  return true;
}

/** Whether a link can be opened now (re-renders when widgets register or leave). */
export function useCanOpen() {
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => version,
    () => 0,
  );
  return (link: NoticeLink | undefined) => !!link && !!openers.get(link.widget)?.length;
}
