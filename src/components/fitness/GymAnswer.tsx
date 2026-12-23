"use client";

import { useId } from "react";
import { ANSWER_LABELS, gymQuestion, type Answer } from "@/lib/gymModel";

/**
 * "Gym today?" with Went / Going / Rest, or, while today is still Going in the evening, "Did you make it?"
 * with Went / Rest. 48px buttons (one-handed at the gym; 44px from 768px with a mouse); pressing the chosen one again clears it.
 * Shared by the Fitness card and the gym reminder banner.
 */
export function GymAnswer({ answer, hour, onAnswer, compact }: { answer: Answer | undefined; hour: number; onAnswer: (a: Answer | undefined) => void; compact?: boolean }) {
  const id = useId();
  const madeIt = gymQuestion(answer, hour) === "made-it";
  const choices: Answer[] = madeIt ? ["went", "rest"] : ["went", "going", "rest"];
  return (
    <div role="group" aria-labelledby={`${id}-q`} className={`grid gap-2 ${compact ? "" : "rounded-xl bg-sunk p-3"}`} data-gym-answer={answer ?? "none"}>
      <span id={`${id}-q`} className="font-display text-[17px] font-bold" data-gym-question>
        {madeIt ? "Did you make it?" : "Gym today?"}
      </span>
      <div className={`grid max-w-md gap-1.5 ${madeIt ? "grid-cols-2" : "grid-cols-3"}`}>
        {choices.map((a) => (
          <button
            key={a}
            type="button"
            aria-pressed={answer === a}
            className="min-h-12 min-w-0 cursor-pointer md:pointer-fine:min-h-11 rounded-xl border border-line bg-surface px-1 text-[16px] font-semibold aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            onClick={() => onAnswer(answer === a ? undefined : a)}
            data-gym={a}
          >
            {ANSWER_LABELS[a]}
          </button>
        ))}
      </div>
    </div>
  );
}
