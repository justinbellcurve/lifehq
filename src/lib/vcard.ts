/*
 * Read a .vcf (vCard 2.1, 3.0 or 4.0: Mac Contacts, icloud.com, Google Contacts, Outlook) in the
 * browser and keep only what Birthdays needs: name, birthday, phones, one email and the UID (to match a
 * re-import). Pure (tested in birthdays.test.ts).
 *
 * Privacy: the file is read card by card, and a card without a usable birthday is dropped right there:
 * nothing of it is returned, kept or counted beyond a number. Photos, addresses, notes and every other
 * field are never read into a result.
 */

export interface Birthday {
  month: number;
  day: number;
  /** Absent when unknown (--MM-DD, or Apple's 1604 placeholder). */
  year?: number;
}

export interface Phone {
  number: string;
  /** "mobile", "home", "work"… from the card's TYPE, when it has one. */
  label?: string;
}

export interface ContactCard {
  uid?: string;
  name: string;
  birthday: Birthday;
  phones: Phone[];
  email?: string;
}

export interface ParseResult {
  cards: ContactCard[];
  /** Cards in the file (with and without birthdays), for "124 of 380 contacts have birthdays". */
  total: number;
}

// ---------- birthdays ----------

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function valid(month: number, day: number, year?: number): Birthday | null {
  if (!Number.isInteger(month) || !Number.isInteger(day) || month < 1 || month > 12 || day < 1 || day > DAYS_IN[month - 1]) return null;
  // Placeholder years: Apple's 1604, and 0000/1900-style "unknown" from other apps (anything before 1800).
  const known = year !== undefined && Number.isInteger(year) && year >= 1800 && year !== 1604;
  // Feb 29 in a year that had none: the date is right, the year can't be.
  if (known && month === 2 && day === 29 && !(year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0))) return { month, day };
  return known ? { month, day, year } : { month, day };
}

/**
 * Every BDAY form we've seen: 1990-04-12, 19900412, with a time (1990-04-12T00:00:00Z,
 * 1990-04-12T00:00:00.000Z), no year (--04-12, --0412), Apple's 1604-04-12 (or X-APPLE-OMIT-YEAR),
 * and text dates ("April 12, 1990", "12 April", "Apr 12").
 */
export function parseBirthday(value: string, omitYear = false): Birthday | null {
  const v = value.trim();
  let m = /^--(\d{2})-?(\d{2})$/.exec(v);
  if (m) return valid(+m[1], +m[2]);
  m = /^(\d{4})-?(\d{2})-?(\d{2})(?:[T ][\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(v);
  if (m) return valid(+m[2], +m[3], omitYear ? undefined : +m[1]);
  // Text: a month name and a day, a year if there is one.
  const words = v.toLowerCase().replace(/[,.]/g, " ").split(/\s+/).filter(Boolean);
  const mi = words.findIndex((w) => MONTHS.includes(w.slice(0, 3)) && /^[a-z]+$/.test(w));
  if (mi >= 0) {
    const nums = words.filter((w) => /^\d{1,4}(st|nd|rd|th)?$/.test(w)).map((w) => parseInt(w, 10));
    const day = nums.find((n) => n >= 1 && n <= 31);
    const year = nums.find((n) => n > 31);
    if (day !== undefined) return valid(MONTHS.indexOf(words[mi].slice(0, 3)) + 1, day, omitYear ? undefined : year);
  }
  return null;
}

// ---------- lines ----------

interface Prop {
  name: string;
  params: Record<string, string[]>;
  value: string;
}

/** vCard text escapes: \n, \, \; \: \\. */
const unescape = (s: string) => s.replace(/\\([nN,;:\\])/g, (_, c: string) => (c === "n" || c === "N" ? "\n" : c));

function decodeQP(s: string, charset: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(s.slice(i + 1, i + 3))) {
      bytes.push(parseInt(s.slice(i + 1, i + 3), 16));
      i += 2;
    } else bytes.push(...new TextEncoder().encode(s[i]));
  }
  return decodeBytes(new Uint8Array(bytes), charset);
}

function decodeBytes(bytes: Uint8Array, charset: string): string {
  try {
    return new TextDecoder(charset || "utf-8").decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

function decodeB64(s: string, charset: string): string {
  try {
    const bin = atob(s.replace(/\s+/g, ""));
    return decodeBytes(Uint8Array.from(bin, (c) => c.charCodeAt(0)), charset);
  } catch {
    return "";
  }
}

/** One content line: `group.NAME;PARAM=a,b;BARE:value`. */
function parseLine(line: string): Prop | null {
  // The value starts at the first ":" outside a quoted parameter value.
  let colon = -1;
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') quoted = !quoted;
    else if (line[i] === ":" && !quoted) {
      colon = i;
      break;
    }
  }
  if (colon < 0) return null;
  const [rawName, ...rawParams] = line.slice(0, colon).split(";");
  const name = rawName.replace(/^[^.]*\./, "").toUpperCase();
  const params: Record<string, string[]> = {};
  for (const p of rawParams) {
    const eq = p.indexOf("=");
    // 2.1 bare parameters (TEL;CELL;PREF, ENCODING via QUOTED-PRINTABLE) are types or encodings.
    const key = eq < 0 ? (/^(QUOTED-PRINTABLE|BASE64|B|8BIT)$/i.test(p) ? "ENCODING" : "TYPE") : p.slice(0, eq).toUpperCase();
    const vals = (eq < 0 ? p : p.slice(eq + 1)).split(",").map((x) => x.replace(/^"|"$/g, "").trim());
    (params[key] ??= []).push(...vals);
  }
  let value = line.slice(colon + 1);
  const enc = params.ENCODING?.[0]?.toUpperCase();
  const charset = params.CHARSET?.[0] ?? "utf-8";
  if (enc === "QUOTED-PRINTABLE") value = decodeQP(value, charset);
  else if (enc === "B" || enc === "BASE64") value = decodeB64(value, charset);
  return { name, params, value };
}

// ---------- cards ----------

const PHONE_LABELS: Record<string, string> = { cell: "mobile", mobile: "mobile", iphone: "iPhone", home: "home", work: "work", main: "main", other: "other" };

function phoneOf(p: Prop): Phone | null {
  const number = p.value.replace(/^tel:/i, "").trim();
  if (!/\d/.test(number)) return null;
  const types = (p.params.TYPE ?? []).map((t) => t.toLowerCase());
  const label = types.map((t) => PHONE_LABELS[t]).find(Boolean);
  return label ? { number, label } : { number };
}

const digits = (s: string) => s.replace(/\D/g, "");
/** The same number written two ways ("+1 416 555 0101" and "416-555-0101"): one ends with the other, 7+ digits. */
const sameNumber = (a: string, b: string) => {
  const [x, y] = [digits(a), digits(b)].sort((p, q) => p.length - q.length);
  return x.length >= 7 ? y.endsWith(x) : x === y;
};

/** A card's useful fields, or null (no birthday, or no name): dropped, nothing kept. */
function readCard(props: Prop[]): ContactCard | null {
  const bday = props.find((p) => p.name === "BDAY");
  if (!bday) return null;
  const omit = !!bday.params["X-APPLE-OMIT-YEAR"];
  const birthday = parseBirthday(unescape(bday.value), omit);
  if (!birthday) return null;
  const fn = props.find((p) => p.name === "FN");
  let name = fn ? unescape(fn.value).trim() : "";
  if (!name) {
    const n = props.find((p) => p.name === "N");
    // N: family;given;additional;prefix;suffix
    const parts = n ? n.value.split(/(?<!\\);/).map((x) => unescape(x).trim()) : [];
    name = [parts[3], parts[1], parts[2], parts[0], parts[4]].filter(Boolean).join(" ");
  }
  name = name.replace(/\s+/g, " ").trim();
  if (!name) return null;
  const phones: Phone[] = [];
  for (const p of props) {
    if (p.name !== "TEL") continue;
    const ph = phoneOf(p);
    if (ph && !phones.some((x) => sameNumber(x.number, ph.number))) phones.push(ph);
  }
  const emails = props.filter((p) => p.name === "EMAIL" && p.value.includes("@"));
  const email = (emails.find((p) => (p.params.TYPE ?? []).some((t) => t.toLowerCase() === "pref") || p.params.PREF) ?? emails[0])?.value.trim();
  const uid = props.find((p) => p.name === "UID")?.value.trim();
  return { ...(uid ? { uid } : {}), name, birthday, phones, ...(email ? { email } : {}) };
}

const WANT = new Set(["FN", "N", "BDAY", "TEL", "EMAIL", "UID"]);

/** A property being read: kept (its lines joined once it ends) or skipped (its lines dropped as they come). */
interface Open {
  keep: boolean;
  /** Quoted-printable (from its first line): a line ending in "=" continues on the next. */
  qp: boolean;
  /** The last line ended in a QP soft break, so the next line continues it whatever it starts with. */
  soft: boolean;
  parts: string[];
}

/**
 * A .vcf read in pieces, in order: `bytes()` for a file's stream (UTF-8, a character split between pieces
 * is fine) or `text()`, then `end()`. Linear in the file's size: what a property is (name, parameters,
 * quoted-printable) is decided from its first line only; a property we don't keep (PHOTO, LOGO, SOUND,
 * KEY, ADR, NOTE, X-…) has its continuation lines dropped without building a string, and a kept one's
 * lines are joined once. Only FN, N, BDAY, TEL, EMAIL and UID are decoded, and a card without a usable
 * birthday or name is dropped at its END.
 */
export class VcfReader {
  private decoder = new TextDecoder("utf-8");
  /** The start of a line whose end hasn't arrived yet. */
  private carry: string[] = [];
  /** The last piece ended in "\r": a "\n" starting the next belongs to it. */
  private cr = false;
  private started = false;
  private open: Open | null = null;
  private props: Prop[] | null = null;
  private cards: ContactCard[] = [];
  private total = 0;

  bytes(chunk: Uint8Array): void {
    this.text(this.decoder.decode(chunk, { stream: true }));
  }

  text(chunk: string): void {
    if (!chunk) return;
    if (!this.started) {
      this.started = true;
      chunk = chunk.replace(/^\uFEFF/, "");
    }
    let i = 0;
    if (this.cr && chunk[0] === "\n") i = 1;
    this.cr = false;
    const n = chunk.length;
    while (i < n) {
      // The next line end: \r\n, \r or \n.
      let j = i;
      while (j < n) {
        const c = chunk.charCodeAt(j);
        if (c === 10 || c === 13) break;
        j++;
      }
      if (j === n) {
        this.carry.push(chunk.slice(i));
        return;
      }
      const piece = chunk.slice(i, j);
      const line = this.carry.length ? (this.carry.push(piece), this.carry.join("")) : piece;
      this.carry = [];
      this.line(line);
      if (chunk.charCodeAt(j) === 13) {
        if (j + 1 === n) {
          this.cr = true;
          return;
        }
        if (chunk.charCodeAt(j + 1) === 10) j++;
      }
      i = j + 1;
    }
  }

  end(): ParseResult {
    this.text(this.decoder.decode());
    if (this.carry.length) {
      const last = this.carry.join("");
      this.carry = [];
      this.line(last);
    }
    this.close();
    return { cards: this.cards, total: this.total };
  }

  private line(raw: string): void {
    const o = this.open;
    if (o && (o.soft || raw.charCodeAt(0) === 32 || raw.charCodeAt(0) === 9)) {
      if (o.keep) {
        if (o.soft) o.parts[o.parts.length - 1] = o.parts[o.parts.length - 1].slice(0, -1);
        o.parts.push(o.soft ? raw : raw.slice(1));
      }
      o.soft = o.qp && raw.endsWith("=");
      return;
    }
    this.close();
    // The name and parameters, from this first line only.
    const stop = raw.search(/[;:]/);
    const name = (stop < 0 ? raw : raw.slice(0, stop)).replace(/^[^.]*\./, "").toUpperCase();
    const colon = raw.indexOf(":");
    const head = colon < 0 ? raw : raw.slice(0, colon + 1);
    const qp = /ENCODING=QUOTED-PRINTABLE|;QUOTED-PRINTABLE/i.test(head);
    // BEGIN and END matter whenever they come; anything else only inside a card.
    const keep = name === "BEGIN" || name === "END" || (this.props !== null && WANT.has(name));
    this.open = { keep, qp, soft: qp && raw.endsWith("="), parts: keep ? [raw] : [] };
  }

  /** The open property has ended: act on it. */
  private close(): void {
    const o = this.open;
    this.open = null;
    if (!o?.keep) return;
    const line = o.parts.join("");
    if (/^BEGIN:VCARD$/i.test(line.trim())) {
      this.props = [];
      return;
    }
    if (/^END:VCARD$/i.test(line.trim())) {
      if (this.props) {
        this.total++;
        const card = readCard(this.props);
        if (card) this.cards.push(card);
      }
      this.props = null; // the card's other fields are gone here
      return;
    }
    if (!this.props) return;
    const p = parseLine(line);
    if (p && WANT.has(p.name)) this.props.push(p);
  }
}

/** Read a whole .vcf held as text (see VcfReader). */
export function parseVcf(text: string): ParseResult {
  const r = new VcfReader();
  r.text(text);
  return r.end();
}
