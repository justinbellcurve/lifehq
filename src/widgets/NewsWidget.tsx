"use client";

import { useRef, useState } from "react";
import { useTileSummary, WidgetSettingsButton } from "@/components/dashboard/WidgetSettingsButton";
import { PlusIcon } from "@/components/icons";
import { ScrollRow } from "@/components/ScrollRow";
import { SlidePanel } from "@/components/SlidePanel";
import { useNews, useNewsSettings, useReadStories } from "@/lib/news";
import { filterStories } from "@/lib/newsModel";
import { chosenTopics, TOPIC_LABELS, type Topic } from "@/lib/newsSources";
import { useFillCount } from "@/lib/useFillCount";
import { useNow } from "@/lib/useNow";
import { NewsPanel, StoryLink } from "./news/NewsPanel";
import { NewsScene } from "./news/NewsScene";
import { SourcePicker } from "./news/SourcePicker";

const ON_CARD = 4;
/** With spare height in its row (desktop grid), the card adds headlines up to this many. */
const ON_CARD_MAX = 8;

/** The 128px band of the scene with the title and the pencil on it (the card is a bleed widget). */
function Header() {
  return (
    <div className="relative flex h-32 shrink-0 items-start justify-between px-5 pt-[18px]">
      <h2 className="font-display text-lg font-bold">News</h2>
      <WidgetSettingsButton />
    </div>
  );
}

/**
 * Headlines from the outlets' own RSS feeds: topic chips (All plus the topics chosen), the newest four, each with a thumbnail
 * (source, how long ago, the headline as published; each opens the story on the outlet's site in a
 * new tab, and looks opened afterwards on this device), "More" (at the end of the chip row) for the full list. Starts empty with
 * "Add sources".
 */
export function NewsWidget() {
  const now = useNow();
  const { settings, empty } = useNewsSettings();
  const { data, error, loading } = useNews(settings);
  const read = useReadStories();
  const [topic, setTopic] = useState<Topic | null>(null);
  const [adding, setAdding] = useState(false);
  const [more, setMore] = useState(false);
  const addRef = useRef<HTMLElement | null>(null);
  const moreRef = useRef<HTMLElement | null>(null);
  const topics = chosenTopics(settings);
  const current = topic && topics.includes(topic) ? topic : null;
  const stories = data?.stories ?? [];
  const matching = filterStories(stories, { topic: current });
  const { attach: fillRef, style: fillStyle, count: fillCount } = useFillCount<HTMLUListElement>({ min: ON_CARD, max: ON_CARD_MAX, total: matching.length, dataKey: `${current}|${matching.slice(0, ON_CARD_MAX).map((s) => s.id).join()}` });
  const shown = matching.slice(0, fillCount);
  const failed = data?.failed ?? [];
  useTileSummary(empty ? "No news yet" : stories[0] ? `${stories[0].source}: ${stories[0].title}` : null);

  const picker = (
    <SlidePanel open={adding} onClose={() => setAdding(false)} title="Add sources" closeLabel="Close add sources" returnFocusRef={addRef}>
      <div className="px-2 pt-1">
        <SourcePicker />
      </div>
    </SlidePanel>
  );

  if (empty) {
    // The scene fills the card; the text sits on the calm sky, clear of the still life at the bottom.
    return (
      <div className="relative flex min-h-[320px] flex-1 flex-col" data-news="empty">
        <NewsScene />
        <Header />
        <div className="relative flex flex-col items-start gap-2 px-5 pt-3 pb-[104px]">
          <p className="font-display text-[28px] leading-[34px] font-bold tracking-[-0.01em]">No news yet</p>
          <p className="max-w-[34ch] text-[15px] text-muted">Pick outlets and sections to see their latest headlines here.</p>
          <button
            type="button"
            className="btn btn-primary mt-1 inline-flex min-h-11 items-center gap-1.5 font-medium"
            aria-haspopup="dialog"
            onClick={(e) => {
              addRef.current = e.currentTarget;
              setAdding(true);
            }}
          >
            <PlusIcon width={18} height={18} /> Add sources
          </button>
        </div>
        {picker}
      </div>
    );
  }

  return (
    <div className="relative flex min-w-0 flex-1 flex-col">
      <NewsScene className="absolute inset-x-0 top-0 h-32" />
      <Header />
      <div className="relative flex min-w-0 flex-1 flex-col gap-3 p-5">
        {/* Topic chips scroll sideways; "More" stays at the end of the row. */}
        <div className="flex min-w-0 items-center gap-2">
          {topics.length > 1 && (
            <ScrollRow current={current} className="-ml-1 flex min-w-0 flex-1 gap-1.5 pl-1" role="group" aria-label="Topics">
              {[null, ...topics].map((t) => (
                <button
                  key={t ?? "all"}
                  type="button"
                  aria-pressed={current === t}
                  className="min-h-11 shrink-0 cursor-pointer rounded-full border border-line px-3.5 text-sm font-medium whitespace-nowrap text-muted aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  onClick={() => setTopic(t)}
                >
                  {t ? TOPIC_LABELS[t] : "All"}
                </button>
              ))}
            </ScrollRow>
          )}
          <button
            type="button"
            className="btn ml-auto min-h-11 shrink-0"
            aria-label="More headlines"
            aria-haspopup="dialog"
            disabled={!stories.length}
            onClick={(e) => {
              moreRef.current = e.currentTarget;
              setMore(true);
            }}
          >
            More
          </button>
        </div>

        {loading && !data ? (
          <ul className="grid gap-4" aria-busy="true" aria-label="Loading headlines">
            {Array.from({ length: 4 }, (_, i) => (
              <li key={i} className="grid gap-2">
                <span className="h-3 w-24 animate-pulse rounded bg-sunk" />
                <span className="h-4 w-full animate-pulse rounded bg-sunk" />
              </li>
            ))}
          </ul>
        ) : error ? (
          <p className="text-muted">Couldn&apos;t load the news. It&apos;ll try again shortly.</p>
        ) : shown.length ? (
          <ul ref={fillRef} style={fillStyle} data-card-list className="grid min-h-0 content-start gap-4" aria-label={current ? `${TOPIC_LABELS[current]} headlines` : "Latest headlines"}>
            {shown.map((s) => (
              <li key={s.id} data-fill-item>{now && <StoryLink story={s} now={now.getTime()} read={read.has(s.id)} />}</li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">{stories.length ? "No headlines in this topic right now." : "No headlines right now."}</p>
        )}

        {failed.length > 0 && (
          <p className="text-sm text-muted" role="status">
            Couldn&apos;t load {failed.map((f) => f.name).join(", ")}.
          </p>
        )}
      </div>

      {now && (
        <NewsPanel open={more} onClose={() => setMore(false)} returnFocusRef={moreRef} stories={stories} topics={topics} now={now.getTime()} initialTopic={current} />
      )}
      {picker}
    </div>
  );
}
