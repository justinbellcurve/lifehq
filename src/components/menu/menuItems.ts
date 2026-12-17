import type { ComponentType } from "react";
import type { SubView } from "@/components/SlidePanel";
import { AccountPanel } from "@/components/auth/AccountPanel";
import { widgetSettingsView, WidgetSettings, WidgetsValue } from "@/components/dashboard/WidgetList";
import { ContrastIcon, GridIcon, SignOutIcon, UserIcon, type Icon } from "@/components/icons";
import { ProfilePanel, ProfileValue } from "@/components/profile/ProfilePanel";
import type { MenuTarget } from "./menuNav";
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
  /** The levels to open on top of `Panel` for `openMenuAt(id, opener, target)` (null: just the panel). */
  deeper?: (target: MenuTarget) => SubView[] | null;
};

/**
 * The app menu. Order here = order in the menu.
 * New setting or module = a panel component + one entry below.
 */
export const menuItems: MenuItem[] = [
  { id: "profile", label: "Profile", Icon: UserIcon, Value: ProfileValue, Panel: ProfilePanel },
  { id: "theme", label: "Theme", Icon: ContrastIcon, Value: ThemeValue, Panel: ThemeSettings },
  // A widget's own settings (e.g. the Trip widget's home airports) live in here, under that widget.
  {
    id: "widgets",
    label: "Widget settings",
    Icon: GridIcon,
    Value: WidgetsValue,
    Panel: WidgetSettings,
    deeper: (target) => {
      const view = widgetSettingsView(target.id, target.section);
      return view && [view];
    },
  },
  { id: "account", label: "Sign out", Icon: SignOutIcon, Panel: AccountPanel, signedInOnly: true },
];
