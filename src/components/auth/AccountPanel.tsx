"use client";

import { useState } from "react";
import { useSyncState } from "@/lib/store";
import { signOut } from "@/lib/sync";

/** Menu sub-panel: who is signed in, and Sign out (this device only). */
export function AccountPanel() {
  const { email, pending, status } = useSyncState();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unsynced = pending > 0 && status !== "syncing";

  return (
    <div className="grid gap-4 px-2">
      {email && (
        <p className="text-sm text-muted">
          Signed in as <span className="text-ink">{email}</span>
        </p>
      )}
      <p className="text-sm text-muted">
        Signing out removes LifeHQ data from this device. Your data stays in your account and your other devices stay
        signed in.
      </p>
      {unsynced && (
        <p className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm">
          {pending} {pending === 1 ? "change hasn't" : "changes haven't"} synced yet and will be lost if you sign out now.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-sm">
          {error}
        </p>
      )}
      <button
        type="button"
        className="btn min-h-11 w-fit font-medium"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const message = await signOut();
          if (message) {
            setError(message);
            setBusy(false);
          }
        }}
      >
        {busy ? "Signing out…" : unsynced ? "Sign out anyway" : "Sign out"}
      </button>
    </div>
  );
}
