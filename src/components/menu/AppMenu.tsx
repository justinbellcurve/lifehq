"use client";

import { useRef, useState } from "react";
import { ChevronRightIcon, MenuIcon } from "@/components/icons";
import { SlidePanel } from "@/components/SlidePanel";
import { useSyncState } from "@/lib/store";
import { menuItems } from "./menuItems";

/** Hamburger button + the app menu (items from menuItems.ts, each with a sub-panel). */
export function AppMenu() {
  const openerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [itemId, setItemId] = useState<string | null>(null);
  const { auth } = useSyncState();
  const items = menuItems.filter((i) => !i.signedInOnly || auth === "signed-in");
  const item = items.find((i) => i.id === itemId);

  return (
    <>
      <button
        ref={openerRef}
        type="button"
        className="icon-btn"
        aria-label="Open menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setItemId(null);
          setOpen(true);
        }}
      >
        <MenuIcon />
      </button>

      <SlidePanel
        open={open}
        onClose={() => setOpen(false)}
        title="Menu"
        closeLabel="Close menu"
        returnFocusRef={openerRef}
        sub={item ? { key: item.id, title: item.label, content: <item.Panel /> } : null}
        onBack={() => setItemId(null)}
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
    </>
  );
}
