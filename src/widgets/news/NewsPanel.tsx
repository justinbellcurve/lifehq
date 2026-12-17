"use client";

import { useId, useMemo, useState } from "react";
import { SlidePanel } from "@/components/SlidePanel";
import { markRead, useReadStories } from "@/lib/news";
import { filterStories, timeAgo, type Story } from "@/lib/newsModel";
import { TOPIC_LABELS, type Topic } from "@/lib/newsSources";

/** One headline: source · how long ago, the headline exactly as published, linking out (new tab). */
export function StoryLink({ story, now, read, summary = false }: { story: Story; now: number; read: boolean; summary?: boolean }) {
  return (
    <article className={`grid gap-1 ${read ? "opacity-70" : ""}`} data-read={read || undefined}>
      <p className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted">
        <span className="truncate font-medium">{story.source}</span>
        {story.time !== null && (
          <>
            <span aria-hidden="true">·</span>
            <time className="shrink-0" dateTime={new Date(story.time).toISOString()}>
              {timeAgo(story.time, now)}
            </time>
          </>
        )}
        {read && <span className="sr-only">(opened)</span>}
      </p>
      <a
        href={story.link}
        target="_blank"
        rel="noopener noreferrer"
        className={`${summary ? "" : "line-clamp-3 "}font-medium break-words underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent ${read ? "text-muted" : ""}`}
        onClick={() => markRead(story.id)}
        onAuxClick={() => markRead(story.id)}
      >
        {story.title}
        <span className="sr-only"> ({story.source}, opens in a new tab)</span>
      </a>
      {summary && story.summary && <p className="text-sm text-muted">{story.summary}</p>}
      {story.also.length > 0 && (
        <p className="text-[13px] text-muted">
          Also in{" "}
          {story.also.map((a, i) => (
            <span key={a.link}>
              {i > 0 && (i === story.also.length - 1 ? " and " : ", ")}
              {summary ? (
                <a href={a.link} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2" onClick={() => markRead(story.id)}>
                  {a.source}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              ) : (
                a.source
              )}
            </span>
          ))}
        </p>
      )}
    </article>
  );
}

/** "More": every headline, filterable by source and topic, with search. */
export function NewsPanel({
  open,
  onClose,
  returnFocusRef,
  stories,
  topics,
  now,
  initialTopic,
}: {
  open: boolean;
  onClose: () => void;
  returnFocusRef: React.RefObject<HTMLElement | null>;
  stories: Story[];
  topics: Topic[];
  now: number;
  initialTopic: Topic | null;
}) {
  const id = useId();
  const read = useReadStories();
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState<Topic | null>(initialTopic);
  const [outlet, setOutlet] = useState<string | null>(null);
  const outlets = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of stories) m.set(s.outletId, s.source);
    return [...m].sort((a, b) => a[1].localeCompare(b[1]));
  }, [stories]);
  const shown = filterStories(stories, { topic, outletId: outlet, query });

  return (
    <SlidePanel open={open} onClose={onClose} title="News" closeLabel="Close news" returnFocusRef={returnFocusRef} size="md">
      <div className="grid gap-4 px-2 pt-1">
        <div className="grid gap-1">
          <label htmlFor={`${id}-q`} className="sr-only">
            Search headlines
          </label>
          <input id={`${id}-q`} type="search" className="field" placeholder="Search headlines" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="grid min-w-0 gap-1">
            <label htmlFor={`${id}-topic`} className="label">
              Topic
            </label>
            <select id={`${id}-topic`} className="field min-w-0" value={topic ?? ""} onChange={(e) => setTopic((e.target.value || null) as Topic | null)}>
              <option value="">All topics</option>
              {topics.map((t) => (
                <option key={t} value={t}>
                  {TOPIC_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          <div className="grid min-w-0 gap-1">
            <label htmlFor={`${id}-src`} className="label">
              Source
            </label>
            <select id={`${id}-src`} className="field min-w-0" value={outlet ?? ""} onChange={(e) => setOutlet(e.target.value || null)}>
              <option value="">All sources</option>
              {outlets.map(([oid, name]) => (
                <option key={oid} value={oid}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {shown.length} headline{shown.length === 1 ? "" : "s"}
        </p>
        {shown.length ? (
          <ul className="grid divide-y divide-line" aria-label="Headlines">
            {shown.map((s) => (
              <li key={s.id} className="flex gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <StoryLink story={s} now={now} read={read.has(s.id)} summary />
                </div>
                {s.image && (
                  // The feed's own image, hotlinked (never stored).
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="mt-5 size-16 shrink-0 rounded-lg bg-sunk object-cover" />
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-6 text-center text-muted">No headlines match.</p>
        )}
      </div>
    </SlidePanel>
  );
}
