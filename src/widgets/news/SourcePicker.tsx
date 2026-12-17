"use client";

import { useId, useState } from "react";
import { ChevronRightIcon, CloseIcon } from "@/components/icons";
import { checkFeed, useNewsSettings } from "@/lib/news";
import { addCustom, NEWS_OUTLETS, removeCustom, toggleSection, type NewsOutlet } from "@/lib/newsSources";

const REGIONS: NewsOutlet["region"][] = ["Canada", "International"];

function Outlet({ outlet }: { outlet: NewsOutlet }) {
  const { settings, change } = useNewsSettings();
  const id = useId();
  const chosen = outlet.sections.filter((s) => settings.sections.includes(s.id)).length;
  const [open, setOpen] = useState(chosen > 0);
  return (
    <li className="rounded-xl border border-line">
      <button type="button" className="menu-row w-full rounded-xl" aria-expanded={open} aria-controls={`${id}-sections`} onClick={() => setOpen(!open)}>
        <span className="grid min-w-0 flex-1 text-left">
          <span className="font-medium">{outlet.name}</span>
          <span className="text-sm text-muted">
            {chosen ? `${chosen} of ${outlet.sections.length} chosen` : `${outlet.sections.length} section${outlet.sections.length === 1 ? "" : "s"}`}
          </span>
        </span>
        <ChevronRightIcon className={`text-muted transition-transform ${open ? "rotate-90" : ""}`} width={18} height={18} />
      </button>
      <fieldset id={`${id}-sections`} hidden={!open} className="grid gap-0.5 px-2 pb-2">
        <legend className="sr-only">{outlet.name} sections</legend>
        {outlet.sections.map((s) => (
          <label key={s.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-sunk">
            <input
              type="checkbox"
              className="size-5 accent-accent"
              checked={settings.sections.includes(s.id)}
              onChange={(e) => change((cur) => toggleSection(cur, s.id, e.target.checked))}
            />
            <span>{s.label}</span>
          </label>
        ))}
      </fieldset>
    </li>
  );
}

/** "Add a feed by URL": checked on the server (a real feed, on a public address) and named before adding. */
function AddByUrl() {
  const { settings, change } = useNewsSettings();
  const id = useId();
  const [url, setUrl] = useState("");
  const [state, setState] = useState<{ kind: "idle" } | { kind: "checking" } | { kind: "found"; url: string; name: string; items: number } | { kind: "error"; message: string }>({ kind: "idle" });

  async function check() {
    // The server checks the address (http/https, public, a real feed); this only catches repeats.
    let href = url.trim();
    try {
      href = new URL(href).href;
    } catch {
      return setState({ kind: "error", message: "That isn't a web address. It should start with https://" });
    }
    if (settings.custom.some((c) => c.url === href)) return setState({ kind: "error", message: "That feed is already added." });
    setState({ kind: "checking" });
    const r = await checkFeed(href);
    setState("error" in r ? { kind: "error", message: r.error } : { kind: "found", url: href, ...r });
  }

  return (
    <section className="grid gap-3" aria-labelledby={`${id}-h`}>
      <h4 id={`${id}-h`} className="font-display text-lg font-bold">
        Add a feed by URL
      </h4>
      {settings.custom.length > 0 && (
        <ul className="grid gap-1" aria-label="Your feeds">
          {settings.custom.map((c) => (
            <li key={c.id} className="flex min-h-11 items-center gap-2 rounded-xl bg-sunk py-1 pr-1 pl-3">
              <span className="grid min-w-0 flex-1">
                <span className="truncate font-medium">{c.name}</span>
                <span className="truncate text-sm text-muted">{c.url}</span>
              </span>
              <button type="button" className="icon-btn" aria-label={`Remove ${c.name}`} onClick={() => change((cur) => removeCustom(cur, c.id))}>
                <CloseIcon width={18} height={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        noValidate
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void check();
        }}
      >
        <label htmlFor={`${id}-url`} className="label">
          Feed address
        </label>
        <div className="flex gap-2">
          <input
            id={`${id}-url`}
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            className="field min-w-0 flex-1"
            placeholder="https://example.com/feed"
            value={url}
            aria-invalid={state.kind === "error"}
            aria-describedby={`${id}-status`}
            onChange={(e) => {
              setUrl(e.target.value);
              setState({ kind: "idle" });
            }}
          />
          <button type="submit" className="btn min-h-11 shrink-0" disabled={!url.trim() || state.kind === "checking"}>
            {state.kind === "checking" ? "Checking…" : "Check"}
          </button>
        </div>
        <div id={`${id}-status`} aria-live="polite">
          {state.kind === "error" && <p className="text-sm font-medium text-danger">{state.message}</p>}
          {state.kind === "found" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3">
              <p className="min-w-0">
                Found <strong className="font-semibold">{state.name}</strong>
                <span className="text-muted"> · {state.items} {state.items === 1 ? "story" : "stories"}</span>
              </p>
              <button
                type="button"
                className="btn btn-primary min-h-11"
                onClick={() => {
                  change((cur) => addCustom(cur, state.url, state.name));
                  setUrl("");
                  setState({ kind: "idle" });
                }}
              >
                Add
              </button>
            </div>
          )}
        </div>
        <p className="text-sm text-muted">Any site&apos;s RSS or Atom feed. LifeHQ checks it&apos;s a real feed first.</p>
      </form>
    </section>
  );
}

/**
 * The outlets, grouped by country; each expands to its sections. Ticks apply at once (synced `news`).
 * `withCustom`: also "Add a feed by URL" (the widget's settings).
 */
export function SourcePicker({ withCustom = false }: { withCustom?: boolean }) {
  return (
    <div className="grid gap-6">
      {REGIONS.map((region) => (
        <section key={region} className="grid gap-2" aria-label={region}>
          <h4 className="label">{region}</h4>
          <ul className="grid gap-2">
            {NEWS_OUTLETS.filter((o) => o.region === region).map((o) => (
              <Outlet key={o.id} outlet={o} />
            ))}
          </ul>
        </section>
      ))}
      {withCustom && <AddByUrl />}
      <p className="text-sm text-muted">Headlines link to each outlet&apos;s own site. LifeHQ never copies the stories.</p>
    </div>
  );
}

/** The News widget's settings (pencil): the same list, plus feeds by URL. */
export function NewsSettings() {
  return <SourcePicker withCustom />;
}
