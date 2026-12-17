"use client";

import { createContext, useContext } from "react";
import type { SubView } from "@/components/SlidePanel";

/**
 * Deeper levels inside a menu panel (Menu > Widget settings > Weather): `push` slides a view in on
 * top, `pop` goes back one. Back and X are handled by the menu's SlidePanel.
 */
export interface MenuNav {
  push: (view: SubView) => void;
  pop: () => void;
}

export const MenuNavContext = createContext<MenuNav>({ push: () => {}, pop: () => {} });
export const useMenuNav = () => useContext(MenuNavContext);

const OPEN = "lifehq:open-menu";

/**
 * Somewhere inside a menu item to open straight at: for "widgets", a widget's settings (`id`), and
 * optionally a part of them (`section`, e.g. a Transit tab's ID, or "add").
 */
export interface MenuTarget {
  id: string;
  section?: string;
}

/**
 * Opens the app menu straight at one of its items (e.g. "widgets"), or deeper at a `target` inside it
 * (`openMenuAt("widgets", el, { id: "weather" })`); Back goes up a level, X closes it all, and focus
 * returns to `opener`.
 */
export function openMenuAt(itemId: string, opener?: HTMLElement | null, target?: MenuTarget) {
  window.dispatchEvent(new CustomEvent(OPEN, { detail: { itemId, opener, target } }));
}

export function onOpenMenu(cb: (itemId: string, opener: HTMLElement | null, target: MenuTarget | null) => void) {
  const listener = (e: Event) => {
    const { itemId, opener, target } = (e as CustomEvent<{ itemId: string; opener?: HTMLElement | null; target?: MenuTarget }>).detail;
    cb(itemId, opener ?? null, target ?? null);
  };
  window.addEventListener(OPEN, listener);
  return () => window.removeEventListener(OPEN, listener);
}
