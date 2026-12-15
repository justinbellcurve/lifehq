import type { ComponentType } from "react";
import { AccountPanel } from "@/components/auth/AccountPanel";
import { WidgetSettings, WidgetsValue } from "@/components/dashboard/WidgetList";
import { ContrastIcon, GridIcon, PlaneIcon, SignOutIcon, type Icon } from "@/components/icons";
import { HomeAirportSettings, HomeAirportValue } from "./HomeAirportSettings";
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
  { id: "widgets", label: "Widgets", Icon: GridIcon, Value: WidgetsValue, Panel: WidgetSettings },
  { id: "home-airport", label: "Home airports", Icon: PlaneIcon, Value: HomeAirportValue, Panel: HomeAirportSettings },
  { id: "account", label: "Sign out", Icon: SignOutIcon, Panel: AccountPanel, signedInOnly: true },
];
