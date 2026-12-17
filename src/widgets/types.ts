import type { ComponentType } from "react";
import type { Icon } from "@/components/icons";
import type { WidgetSize } from "@/lib/dashboard";

export type { WidgetSize };

export interface WidgetDefinition {
  id: string;
  title: string;
  /** One line for the Add widget list. */
  description: string;
  Icon: Icon;
  /** Width on the desktop grid; a short row is widened to fill (see packRows). */
  size: WidgetSize;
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
}
