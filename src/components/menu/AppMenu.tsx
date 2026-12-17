"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRightIcon, MenuIcon } from "@/components/icons";
import { SlidePanel, type SubView } from "@/components/SlidePanel";
import { useSyncState } from "@/lib/store";
import { menuItems } from "./menuItems";
import { MenuNavContext, onOpenMenu, type MenuNav, type MenuTarget } from "./menuNav";

/**
 * Hamburger button + the app menu (items from menuItems.ts, each with a sub-panel). A panel can go
 * deeper with `useMenuNav().push` (e.g. Widget settings > Weather); Back goes up one level.
 */
export function AppMenu() {
  const openerRef = useRef<HTMLButtonElement>(null);
  const returnRef = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [itemId, setItemId] = useState<string | null>(null);
  /** Levels below the item's panel. */
  const [deeper, setDeeper] = useState<SubView[]>([]);
  const { auth } = useSyncState();
  const items = menuItems.filter((i) => !i.signedInOnly || auth === "signed-in");
  const item = items.find((i) => i.id === itemId);

  const nav = useMemo<MenuNav>(() => ({ push: (v) => setDeeper((d) => [...d, v]), pop: () => setDeeper((d) => d.slice(0, -1)) }), []);

  function openAt(id: string | null, opener: HTMLElement | null, target: MenuTarget | null = null) {
    returnRef.current = opener;
    setItemId(id);
    // All levels at once, so the panel opens straight at the deepest (focus on its close button).
    const to = id && target ? menuItems.find((i) => i.id === id)?.deeper?.(target) : null;
    setDeeper(to ?? []);
    setOpen(true);
  }

  // Elsewhere in the app can open the menu at an item (e.g. the dashboard's empty state), or deeper
  // (a widget's pencil: straight to its settings).
  useEffect(() => onOpenMenu((id, opener, target) => openAt(id, opener ?? openerRef.current, target)), []);

  return (
    <MenuNavContext.Provider value={nav}>
      <button
        ref={openerRef}
        type="button"
        className="icon-btn"
        aria-label="Open menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => openAt(null, openerRef.current)}
      >
        <MenuIcon />
      </button>

      <SlidePanel
        open={open}
        onClose={() => setOpen(false)}
        title="Menu"
        closeLabel="Close menu"
        returnFocusRef={returnRef}
        sub={item ? [{ key: item.id, title: item.label, content: <item.Panel /> }, ...deeper] : null}
        onBack={() => (deeper.length ? nav.pop() : setItemId(null))}
      >
        <nav aria-label="Settings">
          <ul className="grid gap-1">
            {items.map(({ id, label, Icon, Value }) => (
              <li key={id}>
                <button type="button" className="menu-row" onClick={() => setItemId(id)}>
                  <Icon className="text-muted" />
                  <span className="flex-1 font-medium">{label}</span>
                  {Value && (
                    <span className="text-sm text-muted">
                      <Value />
                    </span>
                  )}
                  <ChevronRightIcon className="text-muted" width={18} height={18} />
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </SlidePanel>
    </MenuNavContext.Provider>
  );
}
