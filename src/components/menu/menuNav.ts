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

/** Opens the app menu straight at one of its items (e.g. "widgets"); focus returns to `opener` on close. */
export function openMenuAt(itemId: string, opener?: HTMLElement | null) {
  window.dispatchEvent(new CustomEvent(OPEN, { detail: { itemId, opener } }));
}

export function onOpenMenu(cb: (itemId: string, opener: HTMLElement | null) => void) {
  const listener = (e: Event) => {
    const { itemId, opener } = (e as CustomEvent<{ itemId: string; opener?: HTMLElement | null }>).detail;
    cb(itemId, opener ?? null);
  };
  window.addEventListener(OPEN, listener);
  return () => window.removeEventListener(OPEN, listener);
}
