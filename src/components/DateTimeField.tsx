"use client";

interface Props {
  /** Base id: the inputs get `${id}-date` and `${id}-time`. */
  id: string;
  legend: string;
  date: string;
  time: string;
  onDate: (v: string) => void;
  onTime: (v: string) => void;
  min?: string;
}

/**
 * A date + time pair. Every date/time input in the app uses this, or the `.field-date` class:
 * iOS Safari gives these inputs an intrinsic min-width, collapses them when empty and shows no
 * placeholder, so they get explicit sizing and a visible "Date" / "Time" label each.
 */
export function DateTimeField({ id, legend, date, time, onDate, onTime, min }: Props) {
  return (
    <fieldset className="grid min-w-0 gap-1">
      <legend className="label mb-1">{legend}</legend>
      <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-2">
        <div className="grid min-w-0 gap-1">
          <label htmlFor={`${id}-date`} className="text-xs text-muted">
            Date
          </label>
          <input
            id={`${id}-date`}
            type="date"
            className="field field-date"
            value={date}
            min={min || undefined}
            onChange={(e) => onDate(e.target.value)}
          />
        </div>
        <div className="grid min-w-0 gap-1">
          <label htmlFor={`${id}-time`} className="text-xs text-muted">
            Time
          </label>
          <input id={`${id}-time`} type="time" className="field field-date" value={time} onChange={(e) => onTime(e.target.value)} />
        </div>
      </div>
    </fieldset>
  );
}
