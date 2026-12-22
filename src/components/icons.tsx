import type { ReactNode, SVGProps } from "react";

/** Inline stroke icons (24px grid, currentColor). Decorative: label the button, not the icon. */
export type Icon = (props: SVGProps<SVGSVGElement>) => ReactNode;

function make(paths: ReactNode): Icon {
  function StrokeIcon(props: SVGProps<SVGSVGElement>) {
    return (
      <svg
        viewBox="0 0 24 24"
        width={22}
        height={22}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
        {...props}
      >
        {paths}
      </svg>
    );
  }
  return StrokeIcon;
}

export const SunIcon = make(
  <>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
  </>,
);
export const MoonIcon = make(<path d="M20.5 14.1A8.5 8.5 0 1 1 9.9 3.5a6.6 6.6 0 0 0 10.6 10.6Z" />);
export const MenuIcon = make(<path d="M4 7h16M4 12h16M4 17h16" />);
export const CloseIcon = make(<path d="M6 6l12 12M18 6 6 18" />);
export const ChevronLeftIcon = make(<path d="m15 6-6 6 6 6" />);
export const ChevronRightIcon = make(<path d="m9 6 6 6-6 6" />);
export const ChevronDownIcon = make(<path d="m6 9 6 6 6-6" />);
export const CheckIcon = make(<path d="m5 12.5 4.5 4.5L19 7.5" />);
export const ContrastIcon = make(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 3.5v17a8.5 8.5 0 0 0 0-17Z" fill="currentColor" stroke="none" />
  </>,
);

/** Plane pointing right; also drawn filled on the trip card. */
export const PLANE_PATH =
  "M21.5 12c0-.8-.7-1.5-1.5-1.5h-5L10 3H8l2.5 7.5H6L4.5 8H3l1 4-1 4h1.5L6 13.5h4.5L8 21h2l5-7.5h5c.8 0 1.5-.7 1.5-1.5Z";
export const PlaneIcon = make(<path d={PLANE_PATH} />);
export const BedIcon = make(
  <>
    <path d="M3 6v13M3 15h18M21 19v-6a3 3 0 0 0-3-3h-7v5" />
    <circle cx="7" cy="11.5" r="1.75" />
  </>,
);
export const TicketIcon = make(
  <>
    <path d="M3.5 7.5h17v3a1.5 1.5 0 0 0 0 3v3h-17v-3a1.5 1.5 0 0 0 0-3Z" />
    <path d="M14.5 7.5v9" strokeDasharray="1.5 2.25" />
  </>,
);
export const PlusIcon = make(<path d="M12 5v14M5 12h14" />);
export const ArrowRightIcon = make(<path d="M5 12h14M13 6l6 6-6 6" />);
/** Make narrower: two arrows pointing in at a bar. */
export const NarrowerIcon = make(<path d="M2.5 12h6M6 9l3 3-3 3M21.5 12h-6M18 9l-3 3 3 3M12 6v12" />);
/** Make wider: two arrows pointing out from a bar. */
export const WiderIcon = make(<path d="M3 12h6M6 9l-3 3 3 3M21 12h-6M18 9l3 3-3 3M12 6v12" />);
export const PencilIcon = make(<path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4" />);
export const TrashIcon = make(<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.5h10L18 7M9 7V4.5h6V7" />);
export const PhoneIcon = make(
  <path d="M6.5 3.5h3l1.5 4-2 1.25a11 11 0 0 0 6.25 6.25L16.5 13l4 1.5v3a2 2 0 0 1-2 2A15.5 15.5 0 0 1 4.5 5.5a2 2 0 0 1 2-2Z" />,
);
export const MessageIcon = make(<path d="M20 11.5a8 8 0 0 1-11.6 7.1L4 20l1.4-4.2A8 8 0 1 1 20 11.5Z" />);
export const ExternalIcon = make(<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />);
export const CopyIcon = make(
  <>
    <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2" />
    <path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5" />
  </>,
);
export const UploadIcon = make(<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M4.5 15v3.5a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5V15" />);
export const SignOutIcon = make(<path d="M10 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M14.5 16.5 19 12l-4.5-4.5M19 12H9.5" />);
/** Outline star; pass fill="currentColor" for a filled (on) star. */
export const StarIcon = make(<path d="m12 3.5 2.6 5.3 5.9.9-4.25 4.1 1 5.8L12 16.9l-5.25 2.7 1-5.8L3.5 9.7l5.9-.9Z" />);
export const SearchIcon = make(
  <>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4 4" />
  </>,
);
export const CalendarIcon = make(
  <>
    <rect x="4" y="5.5" width="16" height="14.5" rx="2" />
    <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
  </>,
);
export const MinusIcon = make(<path d="M6 12h12" />);
/** A list with ticks (workout logs). */
export const ListIcon = make(<path d="M10 6.5h10M10 12h10M10 17.5h10M4 6.5l1.2 1.2L7.5 5.4M4 12l1.2 1.2 2.3-2.3M4 17.5l1.2 1.2 2.3-2.3" />);
/** A stopwatch (rest timer). */
export const TimerIcon = make(<path d="M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM12 9v4l2.5 1.5M9.5 2.5h5M19 6l1.5-1.5" />);
export const CheckCircleIcon = make(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="m8.5 12.2 2.4 2.4 4.6-5" />
  </>,
);
export const CloudSunIcon = make(
  <>
    <path d="M8 3.5v1.2M3.9 5.4l.9.9M2.5 9.5h1.2M12.1 5.4l-.9.9" />
    <path d="M5.6 12.3A3.6 3.6 0 1 1 11.4 8" />
    <path d="M8.5 19.5h9a3.5 3.5 0 0 0 .3-7 4.8 4.8 0 0 0-9.2 1.1A3 3 0 0 0 8.5 19.5Z" />
  </>,
);
export const TrophyIcon = make(
  <>
    <path d="M7.5 4h9v5a4.5 4.5 0 0 1-9 0V4Z" />
    <path d="M7.5 6H4.5a3 3 0 0 0 3 4M16.5 6h3a3 3 0 0 1-3 4M12 13.5V17M8.5 20h7M9.5 17h5" />
  </>,
);
export const WaveIcon = make(
  <path d="M7.5 11.5 5.6 9.6a1.4 1.4 0 0 1 2-2l3.4 3.4M9 8.3 7.9 7.2a1.4 1.4 0 0 1 2-2l4.7 4.7M12.4 7.4a1.4 1.4 0 0 1 2-2l3.2 3.2c2.7 2.7 2.4 6.6-.3 9.2-2.6 2.6-6.4 2.8-9-.1l-3.5-3.8a1.4 1.4 0 0 1 2-2l1.7 1.7" />,
);
export const GridIcon = make(
  <>
    <rect x="4" y="4" width="7" height="7" rx="1.5" />
    <rect x="13" y="4" width="7" height="7" rx="1.5" />
    <rect x="4" y="13" width="7" height="7" rx="1.5" />
    <rect x="13" y="13" width="7" height="7" rx="1.5" />
  </>,
);
export const TrainIcon = make(
  <>
    <rect x="6" y="3.5" width="12" height="13" rx="3" />
    <path d="M6 11h12M9.5 14h.01M14.5 14h.01M8.5 20.5l1.5-4M15.5 20.5l-1.5-4" />
  </>,
);
/** A rounded subway car front in a tunnel arch (generic: no agency's symbol). */
export const SubwayIcon = make(
  <>
    <path d="M3.5 21V11a8.5 8.5 0 0 1 17 0v10" />
    <rect x="8" y="8.5" width="8" height="9" rx="2" />
    <path d="M8 13h8M10 20l.8-2.5M14 20l-.8-2.5" />
  </>,
);
/** A city bus from the front (generic: no agency's symbol). */
export const BusIcon = make(
  <>
    <rect x="5" y="3" width="14" height="15" rx="2.5" />
    <path d="M5 11h14M8 6h8M8.5 14.5h.01M15.5 14.5h.01M7.5 18v2.5M16.5 18v2.5" />
  </>,
);
export const SwapIcon = make(<path d="M8 4v15M4.5 7.5 8 4l3.5 3.5M16 20V5M19.5 16.5 16 20l-3.5-3.5" />);
export const LocateIcon = make(
  <>
    <circle cx="12" cy="12" r="6.5" />
    <circle cx="12" cy="12" r="2" />
    <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
  </>,
);
/** Drag handle: two columns of dots. */
export const GripIcon = make(
  <>
    <circle cx="9" cy="6" r="1" />
    <circle cx="15" cy="6" r="1" />
    <circle cx="9" cy="12" r="1" />
    <circle cx="15" cy="12" r="1" />
    <circle cx="9" cy="18" r="1" />
    <circle cx="15" cy="18" r="1" />
  </>,
);
export const UserIcon = make(
  <>
    <circle cx="12" cy="8.5" r="3.75" />
    <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
  </>,
);
export const BellIcon = make(<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15ZM10 20.5a2.2 2.2 0 0 0 4 0" />);
export const GlobeIcon = make(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.2-3.5-8.5S9.6 5.9 12 3.5Z" />
  </>,
);
export const NewspaperIcon = make(
  <>
    <path d="M5 5.5h11v13a1.5 1.5 0 0 0 1.5 1.5H6.5A1.5 1.5 0 0 1 5 18.5Z" />
    <path d="M16 9h3v9.5a1.5 1.5 0 0 1-3 0M8 9h5M8 12.5h5M8 16h3" />
  </>,
);
/** A dumbbell, side on (the Fitness widget's icon). */
export const DumbbellIcon = make(<path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11" />);
/** A flexed arm, our own line drawing (a personal record). */
export const FlexIcon = make(
  <>
    <path d="M2.5 14.5c2-.5 2.8-5.3 6.8-5.3 2.6 0 4.1 1.8 4.6 3.8" />
    <path d="M13.6 12.6 12.4 8.6" />
    <path d="M2.5 20h10.8c3.8 0 6.7-1.8 6.7-5 0-.9-.2-1.7-.6-2.5L17 8.2" />
    <path d="M12.4 8.6c-1.3-.4-1.9-1.8-1.4-3l.5-1.2c.4-1 1.5-1.5 2.5-1.2l2.4.8c1 .3 1.6 1.4 1.3 2.5L17 8.2" />
    <path d="m13 5.6 2.2.7" />
  </>,
);
export const CakeIcon = make(
  <>
    <path d="M4 20.5h16M5 20.5v-6.5a1.5 1.5 0 0 1 1.5-1.5h11a1.5 1.5 0 0 1 1.5 1.5v6.5" />
    <path d="M5 16c1.2 1.2 2.8 1.2 4 0s2.8-1.2 4 0 2.8 1.2 4 0 1.6-.8 2-.8M8 12.5V10M12 12.5V10M16 12.5V10" />
    <path d="M8 7.5a1 1 0 0 1-1-1c0-1 1-2.5 1-2.5s1 1.5 1 2.5a1 1 0 0 1-1 1ZM12 7.5a1 1 0 0 1-1-1c0-1 1-2.5 1-2.5s1 1.5 1 2.5a1 1 0 0 1-1 1ZM16 7.5a1 1 0 0 1-1-1c0-1 1-2.5 1-2.5s1 1.5 1 2.5a1 1 0 0 1-1 1Z" />
  </>,
);
export const MailIcon = make(
  <>
    <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
    <path d="m4 7 8 6 8-6" />
  </>,
);
