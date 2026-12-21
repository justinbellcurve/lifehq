"use client";

import { useSyncExternalStore } from "react";
import { CopyIcon, MailIcon, MessageIcon } from "@/components/icons";
import { GREETING, mailtoHref, smsHref, type PersonWithId } from "@/lib/birthdayModel";
import { isApple } from "@/lib/birthdays";

const noop = () => () => {};

/**
 * Ways to say happy birthday: per number, a text with "Happy birthday!" filled in (sms:, works on iPhone
 * and Mac) and Copy number (Windows may have no SMS app); an email when there's an address.
 */
export function ContactOptions({ person, onCopied }: { person: PersonWithId; onCopied: (msg: string) => void }) {
  // The platform is only known in the browser (false while prerendering).
  const apple = useSyncExternalStore(noop, isApple, () => false);
  const first = person.name.split(" ")[0];
  const copy = async (number: string) => {
    try {
      await navigator.clipboard.writeText(number);
      onCopied(`Copied ${number}`);
    } catch {
      onCopied("Couldn't copy. Select the number and copy it instead.");
    }
  };
  if (!person.phones.length && !person.email) return <p className="text-sm text-muted">No phone number or email saved. Edit to add one.</p>;
  return (
    <ul className="grid gap-2" data-contact-options>
      {person.phones.map((ph) => (
        <li key={ph.number} className="grid gap-1 rounded-xl bg-sunk p-3">
          <span className="text-sm text-muted">
            <span className="font-medium text-ink select-all">{ph.number}</span>
            {ph.label ? ` · ${ph.label}` : ""}
          </span>
          <div className="flex flex-wrap gap-2">
            <a className="btn btn-primary inline-flex min-h-11 items-center gap-1.5" href={smsHref(ph.number, apple)} aria-label={`Text ${first} at ${ph.number}, with "${GREETING}" filled in`} data-sms>
              <MessageIcon width={18} height={18} aria-hidden="true" /> Send a text
            </a>
            <button type="button" className="btn inline-flex min-h-11 items-center gap-1.5" aria-label={`Copy number ${ph.number}`} onClick={() => copy(ph.number)} data-copy>
              <CopyIcon width={18} height={18} aria-hidden="true" /> Copy number
            </button>
          </div>
        </li>
      ))}
      {person.email && (
        <li className="grid gap-1 rounded-xl bg-sunk p-3">
          <span className="text-sm font-medium break-all">{person.email}</span>
          <div>
            <a className="btn inline-flex min-h-11 items-center gap-1.5" href={mailtoHref(person.email)} aria-label={`Email ${first} at ${person.email}`} data-mailto>
              <MailIcon width={18} height={18} aria-hidden="true" /> Send an email
            </a>
          </div>
        </li>
      )}
    </ul>
  );
}
