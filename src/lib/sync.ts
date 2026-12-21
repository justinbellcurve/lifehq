"use client";

import type { AuthChangeEvent, RealtimeChannel, Session, SupabaseClient } from "@supabase/supabase-js";
import { cloudEnabled, supabase } from "./supabase";
import { CHECKIN_PREFIX, mergeCheckIn } from "./checkinModel";
import { FITNESS_PREFIX } from "./fitnessModel";
import { mergeItems } from "./itemMap";
import { NOTIFY_PREFIX } from "./notifyModel";
import { BIRTHDAYS_PREFIX } from "./birthdayModel";
import { resolveRemote, stable, type Merge } from "./syncMerge";

/*
 * Sync engine behind useStored(). Each stored key is one row in Supabase `user_data`
 * (user_id, key, value jsonb, updated_at). localStorage stays the offline cache, so reads are
 * instant and work without a connection.
 *
 * - Writes go to localStorage first, are marked dirty, then pushed (upsert).
 * - Pulls (on sign-in, focus, visibility, reconnect, Realtime resubscribe) fetch every row.
 * - Last write wins on updated_at, the time the change was made on its device. The table's trigger
 *   enforces the same rule, so a device that syncs late can't overwrite a newer change.
 * - First sign-in: a local key with no cloud row is uploaded insert-only. Existing cloud data is
 *   never overwritten by local data; a never-synced local value that the cloud replaces is kept
 *   under lifehq-backup:<key>.
 */

export const PREFIX = "lifehq:";
const META = "lifehq-sync:meta";
const USER = "lifehq-sync:user";
const BACKUP = "lifehq-backup:";
const TABLE = "user_data";

// ---------- localStorage ----------

function getItem(k: string): string | null {
  try {
    return window.localStorage.getItem(k);
  } catch {
    return null;
  }
}

function setItem(k: string, v: string | null) {
  try {
    if (v === null) window.localStorage.removeItem(k);
    else window.localStorage.setItem(k, v);
  } catch {
    /* storage unavailable or full */
  }
}

function storageKeys(): string[] {
  try {
    return Object.keys(window.localStorage);
  } catch {
    return [];
  }
}

const keyListeners = new Map<string, Set<() => void>>();

const anyListeners = new Set<() => void>();
const notifyKey = (key: string) => {
  keyListeners.get(key)?.forEach((l) => l());
  anyListeners.forEach((l) => l());
};

/** Listen for a change to any key (e.g. a list of every check-in day). */
export function subscribeAny(cb: () => void) {
  anyListeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key.startsWith(PREFIX)) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    anyListeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

/** Listen for changes to one key (this tab, other tabs, and synced changes). */
export function subscribeKey(key: string, cb: () => void) {
  let set = keyListeners.get(key);
  if (!set) keyListeners.set(key, (set = new Set()));
  set.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === PREFIX + key || e.key === null) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    set.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export const readRaw = (key: string) => getItem(PREFIX + key);

function setLocal(key: string, value: unknown) {
  setItem(PREFIX + key, value === null || value === undefined ? null : JSON.stringify(value));
  notifyKey(key);
}

function parse(raw: string | null): unknown {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** Stored keys starting with `prefix` (without the storage prefix). */
export const keysWithPrefix = (prefix: string) => localKeys().filter((k) => k.startsWith(prefix));

const localKeys = () => storageKeys().filter((k) => k.startsWith(PREFIX)).map((k) => k.slice(PREFIX.length));

/**
 * Keys merged part by part instead of last write wins (see syncMerge.ts): a check-in day, so a tick
 * on the phone and a close-out on the Mac both survive; the Fitness maps (`fitness:prs`, saved,
 * types) item by item, so PRs logged on two devices both stay; the notification centre
 * (`notifications:inbox`) item by item, so read state matches across devices; Birthdays
 * (`birthdays:people`) person by person.
 */
const MERGES: [prefix: string, merge: Merge][] = [
  [CHECKIN_PREFIX, mergeCheckIn],
  [FITNESS_PREFIX, mergeItems],
  [NOTIFY_PREFIX, mergeItems],
  [BIRTHDAYS_PREFIX, mergeItems],
];
const mergeFor = (key: string) => MERGES.find(([p]) => key.startsWith(p))?.[1] ?? null;

// ---------- per-key sync metadata ----------

/** at: when the local value was last changed or synced (ms). dirty: not pushed yet. */
type KeyMeta = { at: number; dirty?: true; insertOnly?: true };
type Meta = Record<string, KeyMeta>;

const readMeta = (): Meta => (parse(getItem(META)) as Meta | null) ?? {};
const writeMeta = (m: Meta) => setItem(META, JSON.stringify(m));
const pendingCount = (m = readMeta()) => Object.values(m).filter((v) => v.dirty).length;

// ---------- state (auth + sync status) ----------

export type AuthState = "unknown" | "signed-out" | "signed-in" | "local";
export type SyncStatus = "synced" | "syncing" | "offline" | "error";
export interface SyncState {
  auth: AuthState;
  email: string | null;
  status: SyncStatus;
  /** Local changes not in the cloud yet. */
  pending: number;
  /** This device has pulled from the cloud since it loaded (or is local-only), so its cache is current. */
  ready: boolean;
}

const SERVER_STATE: SyncState = { auth: "unknown", email: null, status: "synced", pending: 0, ready: false };
let state: SyncState | null = null;
const stateListeners = new Set<() => void>();

function initialState(): SyncState {
  // A device that was signed in shows the dashboard right away; the stored session confirms it.
  const auth: AuthState = !cloudEnabled ? "local" : getItem(USER) ? "signed-in" : "unknown";
  return { auth, email: null, status: navigator.onLine ? "synced" : "offline", pending: pendingCount(), ready: auth === "local" };
}

function setState(patch: Partial<SyncState>) {
  const next = { ...getSyncState(), ...patch };
  const cur = getSyncState();
  if ((Object.keys(next) as (keyof SyncState)[]).every((k) => next[k] === cur[k])) return;
  state = next;
  stateListeners.forEach((l) => l());
}

export const getSyncState = () => (state ??= initialState());
export const getServerSyncState = () => SERVER_STATE;

export function subscribeSync(cb: () => void) {
  stateListeners.add(cb);
  start();
  return () => {
    stateListeners.delete(cb);
  };
}

// ---------- engine ----------

let started = false;
let userId: string | null = null;
let channel: RealtimeChannel | null = null;
let channelUser: string | null = null;

function start() {
  if (started) return;
  started = true;
  const sb = supabase();
  if (!sb) return setState({ auth: "local", ready: true });

  sb.auth.onAuthStateChange((event, session) => {
    // Supabase calls inside this callback can deadlock the auth lock; run them after it returns.
    setTimeout(() => onSession(sb, event, session), 0);
  });

  const resync = () => requestSync(true);
  window.addEventListener("online", resync);
  window.addEventListener("offline", () => setState({ status: "offline" }));
  window.addEventListener("focus", resync);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") resync();
  });
}

function onSession(sb: SupabaseClient, event: AuthChangeEvent, session: Session | null) {
  if (session?.user) {
    const changed = userId !== session.user.id;
    userId = session.user.id;
    setItem(USER, userId);
    setState({ auth: "signed-in", email: session.user.email ?? null });
    subscribeRealtime(sb, userId);
    if (changed || getSyncState().status !== "synced") requestSync(true);
    return;
  }
  // No usable session. Offline with an expired token still counts as signed in on a device that
  // was signed in: keep working from the cache and sync once the connection is back.
  if (event !== "SIGNED_OUT" && getItem(USER) && !navigator.onLine) {
    userId = getItem(USER);
    setState({ auth: "signed-in", status: "offline" });
    return;
  }
  userId = null;
  setItem(USER, null);
  if (channel) void sb.removeChannel(channel);
  channel = channelUser = null;
  setState({ auth: "signed-out", ready: false });
}

function subscribeRealtime(sb: SupabaseClient, uid: string) {
  if (channelUser === uid) return;
  if (channel) void sb.removeChannel(channel);
  channelUser = uid;
  channel = sb
    .channel(`user_data:${uid}`)
    .on("postgres_changes", { event: "*", schema: "public", table: TABLE, filter: `user_id=eq.${uid}` }, (payload) => {
      const row = payload.new as Partial<Row>;
      if (!row.key || !row.updated_at) return;
      const m = readMeta();
      applyRemote(row as Row, m);
      writeMeta(m);
    })
    .subscribe((status) => {
      // Catch up on anything missed while the socket was down.
      if (status === "SUBSCRIBED") requestSync(true);
    });
}

interface Row {
  key: string;
  value: unknown;
  updated_at: string;
}

/** Take a cloud row if it is newer than what this device has, or merge it (mergeable keys). Mutates m. */
function applyRemote(row: Row, m: Meta) {
  const at = Date.parse(row.updated_at);
  const meta = m[row.key];
  const raw = readRaw(row.key);
  const local = raw !== null || meta ? { value: parse(raw), at: meta?.at ?? 0 } : null;
  const r = resolveRemote(local, !!meta?.dirty, { value: row.value, at }, mergeFor(row.key), Date.now());
  if (r.action === "keep") return;
  if (r.action === "write") {
    setLocal(row.key, r.value);
    m[row.key] = { at: r.at, dirty: true };
    requestSync(false, 300);
    return;
  }
  if (raw !== null && (!meta || meta.dirty) && stable(parse(raw)) !== stable(row.value)) {
    setItem(BACKUP + row.key, raw); // a local change the cloud replaces is kept, not lost
  }
  setLocal(row.key, row.value);
  m[row.key] = { at };
}

let needPull = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> | null = null;

function requestSync(pull: boolean, delay = 0) {
  if (pull) needPull = true;
  clearTimeout(timer);
  timer = setTimeout(() => void runSync(), delay);
}

/** Pull (when asked) then push, repeating while new work arrives. One run at a time. */
function runSync(): Promise<void> {
  if (running) {
    requestSync(false, 300); // try again after the current run
    return running;
  }
  running = (async () => {
    const sb = supabase();
    try {
      while (sb && userId && getSyncState().auth === "signed-in" && (needPull || pendingCount())) {
        if (!navigator.onLine) return setState({ status: "offline", pending: pendingCount() });
        setState({ status: "syncing" });
        if (needPull) {
          needPull = false;
          await pull(sb, userId).catch((e) => {
            needPull = true;
            throw e;
          });
          setState({ ready: true });
        }
        await push(sb, userId);
      }
      setState({ status: navigator.onLine ? "synced" : "offline", pending: pendingCount() });
    } catch (e) {
      console.warn("LifeHQ sync failed:", e);
      setState({ status: navigator.onLine && !isNetworkError(e) ? "error" : "offline", pending: pendingCount() });
    }
  })().finally(() => {
    running = null;
  });
  return running;
}

const isNetworkError = (e: unknown) =>
  e instanceof TypeError || /fetch|network|load failed/i.test(String((e as { message?: string })?.message ?? e));

async function pull(sb: SupabaseClient, uid: string) {
  // RLS returns only this user's rows; the filter keeps the query explicit.
  const { data, error } = await sb.from(TABLE).select("key, value, updated_at").eq("user_id", uid);
  if (error) throw error;
  const m = readMeta();
  const inCloud = new Set<string>();
  for (const row of data as Row[]) {
    inCloud.add(row.key);
    applyRemote(row, m);
  }
  // First sign-in (or a key new on this device): upload it, insert-only, so cloud data always wins.
  for (const key of localKeys()) {
    if (!inCloud.has(key) && !m[key]?.dirty) m[key] = { at: m[key]?.at ?? Date.now(), dirty: true, insertOnly: true };
  }
  writeMeta(m);
}

async function push(sb: SupabaseClient, uid: string) {
  // Mergeable keys: pull and merge their cloud rows first, so a push never drops the other device's part.
  const toMerge = Object.entries(readMeta())
    .filter(([k, v]) => v.dirty && !v.insertOnly && mergeFor(k))
    .map(([k]) => k);
  if (toMerge.length) {
    const { data, error } = await sb.from(TABLE).select("key, value, updated_at").eq("user_id", uid).in("key", toMerge);
    if (error) throw error;
    const m = readMeta();
    for (const row of data as Row[]) applyRemote(row, m);
    writeMeta(m);
  }
  const dirty = Object.entries(readMeta()).filter(([, v]) => v.dirty);
  if (!dirty.length) return;
  const toRow = ([key, v]: [string, KeyMeta]) => ({
    user_id: uid,
    key,
    value: parse(readRaw(key)),
    updated_at: new Date(v.at).toISOString(),
  });
  const updates = dirty.filter(([, v]) => !v.insertOnly).map(toRow);
  const inserts = dirty.filter(([, v]) => v.insertOnly).map(toRow);
  if (updates.length) {
    const { data, error } = await sb.from(TABLE).upsert(updates, { onConflict: "user_id,key" }).select("key");
    if (error) throw error;
    // The trigger skips a write older than the cloud row: pull the newer value down.
    if ((data?.length ?? 0) < updates.length) needPull = true;
  }
  if (inserts.length) {
    const { error } = await sb.from(TABLE).upsert(inserts, { onConflict: "user_id,key", ignoreDuplicates: true });
    if (error) throw error;
    needPull = true; // a row that already existed was kept; pull it down
  }
  // Clear dirty flags, except for keys changed again while the push was in flight.
  const m = readMeta();
  for (const [key, v] of dirty) if (m[key]?.at === v.at) m[key] = { at: v.at };
  writeMeta(m);
}

// ---------- public API ----------

/** Save a value (null removes it). Local first, then synced when signed in. */
export function write<T>(key: string, value: T | null) {
  setLocal(key, value);
  if (!cloudEnabled) return;
  const m = readMeta();
  m[key] = { at: Math.max(Date.now(), (m[key]?.at ?? 0) + 1), dirty: true };
  writeMeta(m);
  setState({ pending: pendingCount(m) });
  requestSync(false, 300);
}

/** Read-modify-write one key from its latest stored value (not a render's possibly stale copy). */
export function update<T>(key: string, fn: (current: T | null) => T | null) {
  write(key, fn(parse(readRaw(key)) as T | null));
}

/** The signed-in user's access token, for calling LifeHQ's own API routes. */
export async function accessToken(): Promise<string | null> {
  const { data } = (await supabase()?.auth.getSession()) ?? { data: { session: null } };
  return data.session?.access_token ?? null;
}

export async function signIn(email: string, password: string): Promise<string | null> {
  const sb = supabase();
  if (!sb) return "Sign-in isn't set up for this build.";
  const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (!error) return null;
  if (error.status === 400 || /invalid login credentials/i.test(error.message)) return "That email and password don't match.";
  if (!navigator.onLine || isNetworkError(error)) return "Can't reach the server. Check your connection and try again.";
  if (error.status === 429) return "Too many attempts. Wait a minute and try again.";
  return error.message;
}

/**
 * Sign out of this device only (other devices stay signed in), after one last push.
 * Clears this device's copy of the data; the cloud keeps it.
 */
export async function signOut(): Promise<string | null> {
  const sb = supabase();
  if (!sb) return null;
  await runSync();
  const { error } = await sb.auth.signOut({ scope: "local" });
  if (error) return "Couldn't sign out. Check your connection and try again.";
  const keys = localKeys();
  for (const k of storageKeys()) if (k.startsWith(PREFIX) || k.startsWith(BACKUP) || k.startsWith("lifehq-sync:")) setItem(k, null);
  keys.forEach(notifyKey);
  setState({ pending: 0, status: "synced" });
  return null;
}
