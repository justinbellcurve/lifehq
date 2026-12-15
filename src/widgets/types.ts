import type { ComponentType } from "react";
import type { Icon } from "@/components/icons";
import type { WidgetSize } from "@/lib/dashboard";

export type { WidgetSize };

export interface WidgetDefinition {
  id: string;
  title: string;
  /** One line for the widget list (Add widget, menu > Widgets). */
  description: string;
  Icon: Icon;
  /** Width on the desktop grid; a short row is widened to fill (see packRows). */
  size: WidgetSize;
  /** Show in the phone "glance" view. Desktop shows everything. */
  onPhone: boolean;
  /** The widget paints the whole card (e.g. a photo background) and renders its own title and padding. */
  bleed?: boolean;
  /** Always first and never moved or removed (the greeting: it holds the menu). */
  fixed?: boolean;
  Component: ComponentType;
}
