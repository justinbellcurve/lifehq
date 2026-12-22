"use client";

import { useState, type InputHTMLAttributes } from "react";
import { MinusIcon, PlusIcon } from "@/components/icons";

/**
 * A number typed as text (so "50." or "1:3" can be typed on the way), shown in the value's own format.
 * Its text follows the value when the value changes from outside (a stepper, a prefill).
 */
export function NumField({
  value,
  format,
  parse,
  onValue,
  className = "",
  ...rest
}: {
  value: number | undefined;
  format: (n: number) => string;
  parse: (s: string) => number | undefined;
  onValue: (n: number | undefined) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [text, setText] = useState(value === undefined ? "" : format(value));
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (parse(text) !== value) setText(value === undefined ? "" : format(value));
  }
  return (
    <input
      {...rest}
      className={`field min-h-12 min-w-0 text-center font-display text-2xl font-bold tabular-nums ${className}`}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onValue(parse(e.target.value));
      }}
    />
  );
}

/** − [value] + with 48px buttons (one-handed, at the gym) and a label above. */
export function Stepper({
  id,
  label,
  value,
  onValue,
  step,
  min = 0,
  format,
  parse,
  inputMode = "numeric",
  unit,
}: {
  id: string;
  label: string;
  value: number | undefined;
  onValue: (n: number | undefined) => void;
  /** The next value up (+1) or down (−1). */
  step: (from: number | undefined, dir: 1 | -1) => number;
  min?: number;
  format: (n: number) => string;
  parse: (s: string) => number | undefined;
  inputMode?: "numeric" | "decimal";
  unit?: string;
}) {
  const down = value !== undefined && step(value, -1) >= min && step(value, -1) < value;
  return (
    <div className="grid min-w-0 gap-1" data-stepper={id}>
      <label htmlFor={id} className="label">
        {label}
        {unit ? ` (${unit})` : ""}
      </label>
      <div className="grid grid-cols-[3rem_minmax(0,1fr)_3rem] items-center gap-1.5">
        <button type="button" className="btn grid size-12 place-items-center p-0" aria-label={`Less ${label.toLowerCase()}`} disabled={!down} onClick={() => onValue(step(value, -1))} data-step="down">
          <MinusIcon width={20} height={20} />
        </button>
        <NumField id={id} value={value} format={format} parse={parse} onValue={onValue} inputMode={inputMode} />
        <button type="button" className="btn grid size-12 place-items-center p-0" aria-label={`More ${label.toLowerCase()}`} onClick={() => onValue(step(value, 1))} data-step="up">
          <PlusIcon width={20} height={20} />
        </button>
      </div>
    </div>
  );
}
