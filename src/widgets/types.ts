import type { ComponentType } from "react";
import type { Icon } from "@/components/icons";
import type { WidthSpec } from "@/lib/widths";

export interface WidgetDefinition {
  id: string;
  title: string;
  /** One line for the Add widget list. */
  description: string;
  Icon: Icon;
  /**
   * Desktop width in columns of 12 (3, 6, 9, 12 = 25–100%): the narrowest it allows and its default.
   * People change it with the arrows beside the pencil; a short row widens its widgets (widths.ts).
   * Below lg every widget is full width. The widget lays itself out with container queries.
   */
  width: WidthSpec;
  /** The widget paints the whole card (e.g. a photo background) and renders its own title and padding. */
  bleed?: boolean;
  /** Always first and never moved or removed (the greeting: it holds the menu). */
  fixed?: boolean;
  Component: ComponentType;
  /**
   * The widget's own settings, shown first in Menu > Widget settings > this widget (above Hide on
   * mobile and Remove widget, which every widget gets). `section` is where to open them, from the
   * widget's pencil (e.g. Transit: the current tab's ID, or "add").
   */
  Settings?: ComponentType<{ section?: string }>;
  /**
   * Its notification options, shown in one "Notifications" section of its settings (after
   * `Settings`); the notification centre links straight to it (section "notifications"). Each option
   * stores a push choice for the future push job.
   */
  Notifications?: ComponentType;
}
