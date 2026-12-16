import type { ComponentType } from "react";
import { AccountPanel } from "@/components/auth/AccountPanel";
import { WidgetSettings, WidgetsValue } from "@/components/dashboard/WidgetList";
import { ContrastIcon, GridIcon, SignOutIcon, type Icon } from "@/components/icons";
import { ThemeSettings, ThemeValue } from "./ThemeSettings";

export type MenuItem = {
  id: string;
  label: string;
  Icon: Icon;
  /** Optional current value shown on the right of the row (e.g. the chosen theme). */
  Value?: ComponentType;
  /** Body of the sub-panel that slides in; the menu supplies its header and back button. */
  Panel: ComponentType;
  /** Only shown when signed in to sync. */
  signedInOnly?: boolean;
};

/**
 * The app menu. Order here = order in the menu.
 * New setting or module = a panel component + one entry below.
 */
export const menuItems: MenuItem[] = [
  { id: "theme", label: "Theme", Icon: ContrastIcon, Value: ThemeValue, Panel: ThemeSettings },
  // A widget's own settings (e.g. the Trip widget's home airports) live in here, under that widget.
  { id: "widgets", label: "Widget settings", Icon: GridIcon, Value: WidgetsValue, Panel: WidgetSettings },
  { id: "account", label: "Sign out", Icon: SignOutIcon, Panel: AccountPanel, signedInOnly: true },
];
