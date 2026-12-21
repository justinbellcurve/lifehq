"use client";

import { createContext } from "react";

/**
 * True inside a widget that's collapsed on a phone: its fast polling (live scores, live transit times,
 * News refresh: remotes made with `fast`) waits until it's expanded or the screen is wide again,
 * which saves battery. Slower refreshes carry on. Outside a dashboard tile it's always false.
 */
export const PollPause = createContext(false);
