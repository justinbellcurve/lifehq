// Birthdays: vCard parsing, import matching, dates in the profile zone, the card, the list and the
// favourites' alert. Made-up names, example.com emails and 555 numbers only. Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addPerson,
  ageNow,
  applyImport,
  birthdayIn,
  CARD_FILL_MAX,
  cardPicks,
  cardTotal,
  cardSections,
  deletePerson,
  dismissBirthdays,
  dueBirthdayAlerts,
  editPerson,
  filterPeople,
  instantAt,
  listPeople,
  mailtoHref,
  ordinal,
  planImport,
  readBirthdayNotify,
  readDismissedBirthdays,
  relDays,
  restorePerson,
  setFavourite,
  smsHref,
  sortPeople,
  todayIn,
  todayLine,
  type PersonWithId,
} from "./birthdayModel.ts";
import { mergeItems } from "./itemMap.ts";
import { parseBirthday, parseVcf, VcfReader } from "./vcard.ts";

const card = (lines: string[]) => ["BEGIN:VCARD", ...lines, "END:VCARD"].join("\r\n");
const ZONE = "America/Toronto";
const at = (iso: string) => Date.parse(iso);

describe("vCard: birthdays", () => {
  it("parses every BDAY form", () => {
    assert.deepEqual(parseBirthday("1990-04-12"), { month: 4, day: 12, year: 1990 });
    assert.deepEqual(parseBirthday("19900412"), { month: 4, day: 12, year: 1990 });
    assert.deepEqual(parseBirthday("1990-04-12T00:00:00Z"), { month: 4, day: 12, year: 1990 });
    assert.deepEqual(parseBirthday("1990-04-12T00:00:00.000Z"), { month: 4, day: 12, year: 1990 });
    assert.deepEqual(parseBirthday("--04-12"), { month: 4, day: 12 });
    assert.deepEqual(parseBirthday("--0412"), { month: 4, day: 12 });
    assert.deepEqual(parseBirthday("April 12, 1990"), { month: 4, day: 12, year: 1990 });
    assert.deepEqual(parseBirthday("12 Apr"), { month: 4, day: 12 });
  });
  it("Apple's 1604 (or X-APPLE-OMIT-YEAR) and other placeholder years mean no year", () => {
    assert.deepEqual(parseBirthday("1604-07-01"), { month: 7, day: 1 });
    assert.deepEqual(parseBirthday("2000-07-01", true), { month: 7, day: 1 });
    assert.deepEqual(parseBirthday("0000-07-01"), { month: 7, day: 1 });
    const { cards } = parseVcf(card(["VERSION:3.0", "FN:Robin Example", "BDAY;X-APPLE-OMIT-YEAR=1604:1604-07-01"]));
    assert.deepEqual(cards[0].birthday, { month: 7, day: 1 });
  });
  it("Feb 29: kept; with a year that had none, the year is dropped", () => {
    assert.deepEqual(parseBirthday("1996-02-29"), { month: 2, day: 29, year: 1996 });
    assert.deepEqual(parseBirthday("--02-29"), { month: 2, day: 29 });
    assert.deepEqual(parseBirthday("1997-02-29"), { month: 2, day: 29 });
  });
  it("rejects impossible dates", () => {
    for (const v of ["1990-13-01", "1990-04-31", "--00-10", "soon", ""]) assert.equal(parseBirthday(v), null, v);
  });
});

describe("vCard: cards", () => {
  it("keeps only contacts with a birthday, and only name, birthday, phones, email, UID", () => {
    const text = [
      card(["VERSION:3.0", "UID:test-uid-1", "FN:Alex Example", "N:Example;Alex;;;", "BDAY:1996-12-17", "TEL;type=CELL;type=pref:+1 416 555 0101", "TEL;type=HOME:(416) 555-0102", "TEL;type=WORK:416-555-0101", "EMAIL;type=INTERNET:alex@example.com", "ADR;type=HOME:;;1 Test St;Testville;;;", "NOTE:private note", "PHOTO;ENCODING=b;TYPE=JPEG:/9j/4AAQSkZJRgABAQ"]),
      card(["VERSION:3.0", "FN:No Birthday Person", "TEL:555-0199", "EMAIL:nobday@example.com"]),
      card(["VERSION:3.0", "FN:Bad Birthday", "BDAY:not a date"]),
    ].join("\r\n");
    const { cards, total } = parseVcf(text);
    assert.equal(total, 3);
    assert.equal(cards.length, 1);
    assert.deepEqual(cards[0], {
      uid: "test-uid-1",
      name: "Alex Example",
      birthday: { month: 12, day: 17, year: 1996 },
      phones: [{ number: "+1 416 555 0101", label: "mobile" }, { number: "(416) 555-0102", label: "home" }],
      email: "alex@example.com",
    });
    assert.doesNotMatch(JSON.stringify(cards), /No Birthday|nobday|0199|private note|Test St|9j/);
  });
  it("folded lines, escapes, the N field, groups and vCard 4 tel: URIs", () => {
    const text = card(["VERSION:4.0", "N:Ex\\,ample;Jo;;Dr.;", "BDAY:--0315", "item1.TEL;VALUE=uri;TYPE=cell:tel:+1-555-0103", "item1.X-ABLABEL:_$!<Mobile>!$_", "EMAIL;PREF=1:jo@exa", " mple.com"]);
    const [c] = parseVcf(text).cards;
    assert.equal(c.name, "Dr. Jo Ex,ample");
    assert.deepEqual(c.phones, [{ number: "+1-555-0103", label: "mobile" }]);
    assert.equal(c.email, "jo@example.com");
  });
  it("odd encodings: 2.1 quoted-printable (soft breaks, UTF-8), base64, LF-only, a BOM", () => {
    const qp = "\uFEFFBEGIN:VCARD\nVERSION:2.1\nFN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=C3=89lodie =\nTest\nBDAY:1988-01-05\nTEL;CELL:555-0104\nEND:VCARD\n";
    const [a] = parseVcf(qp).cards;
    assert.equal(a.name, "Élodie Test");
    assert.deepEqual(a.phones, [{ number: "555-0104", label: "mobile" }]);
    const b64 = card(["VERSION:3.0", `FN;ENCODING=b;CHARSET=UTF-8:${Buffer.from("Zoë Sample").toString("base64")}`, "BDAY:2001-06-30"]);
    assert.equal(parseVcf(b64).cards[0].name, "Zoë Sample");
  });
  it("a card with no name is dropped too", () => {
    assert.equal(parseVcf(card(["VERSION:3.0", "BDAY:1990-01-01", "TEL:555-0105"])).cards.length, 0);
  });
});

describe("vCard: large files, read in pieces", () => {
  /** Feed `text` to a reader in pieces of `size` bytes (UTF-8), as file.stream() would. */
  const inPieces = (text: string, size: number) => {
    const bytes = new TextEncoder().encode(text);
    const r = new VcfReader();
    for (let i = 0; i < bytes.length; i += size) r.bytes(bytes.subarray(i, i + size));
    return r.end();
  };
  const robin = ["VERSION:3.0", "UID:big-1", "FN:Robin Example", "BDAY:1990-04-12", "TEL;type=CELL:555-0106"];

  it("a 20,000-line folded PHOTO parses in well under a second", () => {
    const photo = ["PHOTO;ENCODING=b;TYPE=JPEG:" + "A".repeat(74), ...Array.from({ length: 20_000 }, () => " " + "QUJDRA".repeat(12))];
    const text = card([...robin.slice(0, 3), ...photo, ...robin.slice(3)]);
    const t0 = performance.now();
    const { cards } = parseVcf(text);
    const ms = performance.now() - t0;
    assert.equal(cards.length, 1);
    assert.deepEqual(cards[0].phones, [{ number: "555-0106", label: "mobile" }]);
    assert.ok(ms < 1000, `took ${ms.toFixed(0)} ms`);
    // Streamed in small pieces too.
    assert.equal(inPieces(text, 4096).cards.length, 1);
  });
  it("a long kept property is joined in linear time", () => {
    const note = ["NOTE:x", ...Array.from({ length: 20_000 }, () => " y")];
    const fn = ["FN:Robin ", ...Array.from({ length: 20_000 }, () => " E")];
    const t0 = performance.now();
    const [c] = parseVcf(card(["VERSION:3.0", ...fn, "BDAY:1990-04-12", ...note])).cards;
    assert.ok(performance.now() - t0 < 1000);
    assert.equal(c.name, "Robin " + "E".repeat(20_000));
  });
  it("gives the same cards whatever the piece size: folds, CRLF and UTF-8 characters split between pieces", () => {
    const text = [
      card([...robin, "EMAIL:robin@exa", " mple.com", "PHOTO;ENCODING=b:" + "QUJD".repeat(40), " " + "RA==".repeat(30)]),
      card(["VERSION:3.0", "FN:Zoë Ångström 😀", "BDAY:--07-01", "TEL:555-0107"]),
      "BEGIN:VCARD\nVERSION:2.1\nFN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=C3=89lodie =\nTest\nBDAY:1988-01-05\nEND:VCARD",
    ].join("\r\n");
    const whole = parseVcf(text);
    assert.equal(whole.cards.length, 3);
    assert.equal(whole.cards[0].email, "robin@example.com");
    assert.equal(whole.cards[1].name, "Zoë Ångström 😀");
    assert.equal(whole.cards[2].name, "Élodie Test");
    // Every piece size from 1 byte up splits each fold, CRLF and multi-byte character somewhere.
    for (const size of [1, 2, 3, 5, 7, 13, 64]) assert.deepEqual(inPieces(text, size), whole, `pieces of ${size}`);
  });
  it("a CRLF split exactly between two pieces is one line end", () => {
    const r = new VcfReader();
    r.text("BEGIN:VCARD\r\nFN:Robin Example\r");
    r.text("\nBDAY:1990-04-12\r");
    r.text("\n TEL:555-0106\r\nEND:VCARD");
    // " TEL…" after the split CRLF is a continuation of BDAY, so the date is unreadable and the card dropped:
    // proof the \n wasn't taken as an empty line.
    assert.deepEqual(r.end(), { cards: [], total: 1 });
    const r2 = new VcfReader();
    r2.text("BEGIN:VCARD\r\nFN:Robin Ex\r");
    r2.text("\n ample\r\nBDAY:1990-04-12\r\nEND:VCARD\r");
    r2.text("\n");
    assert.equal(r2.end().cards[0].name, "Robin Example");
  });
});

const T = at("2026-12-17T15:00:00Z");
const alex = { uid: "u-alex", name: "Alex Example", birthday: { month: 12, day: 17, year: 1996 }, phones: [{ number: "555-0101" }] };
const sam = { name: "Sam Sample", birthday: { month: 4, day: 2 }, phones: [], email: "sam@example.com" };

describe("import matching", () => {
  it("first import adds everyone ticked; the same file again changes nothing and never duplicates", () => {
    const rows = planImport(null, [alex, sam]);
    assert.deepEqual(rows.map((r) => [r.status, r.ticked]), [["new", true], ["new", true]]);
    const m = applyImport(null, rows, T);
    assert.equal(listPeople(m).length, 2);
    const again = planImport(m, [alex, sam, alex]);
    assert.deepEqual(again.map((r) => r.status), ["same", "same"]);
    assert.equal(listPeople(applyImport(m, again, T + 1000)).length, 2);
  });
  it("two devices importing the same file get the same ids", () => {
    const a = applyImport(null, planImport(null, [alex, sam]), T);
    const b = applyImport(null, planImport(null, [alex, sam]), T + 5000);
    assert.equal(listPeople(mergeItems(a, b)).length, 2);
  });
  it("matches by UID even when the name changed; else by name + birthday", () => {
    const m = applyImport(null, planImport(null, [alex, sam]), T);
    const rows = planImport(m, [{ ...alex, name: "Alexandra Example" }, { ...sam, name: "  sam  SÁMPLE " }]);
    assert.deepEqual(rows.map((r) => r.status), ["update", "update"]);
    const after = listPeople(applyImport(m, rows, T + 1));
    assert.equal(after.length, 2);
    assert.ok(after.some((p) => p.name === "Alexandra Example"));
  });
  it("never overwrites hand edits or the favourite", () => {
    let m: unknown = applyImport(null, planImport(null, [alex]), T);
    const id = listPeople(m)[0].id;
    m = editPerson(m, id, { name: "Alex E.", birthday: alex.birthday, phones: alex.phones, note: "likes tea" }, T + 1);
    m = setFavourite(m, id, true, T + 2);
    m = applyImport(m, planImport(m, [{ ...alex, name: "Alex Example", phones: [{ number: "555-0109" }], email: "new@example.com" }]), T + 3);
    const [p] = listPeople(m);
    assert.equal(p.name, "Alex E."); // edited by hand: kept
    assert.equal(p.fav, true);
    assert.equal(p.note, "likes tea");
    assert.deepEqual(p.phones, [{ number: "555-0109" }]); // not edited: updated
    assert.equal(p.email, "new@example.com");
  });
  it("someone deleted shows unticked as removed, and only comes back if ticked", () => {
    let m: unknown = applyImport(null, planImport(null, [alex, sam]), T);
    const id = listPeople(m).find((p) => p.name === "Sam Sample")!.id;
    m = deletePerson(m, id, T + 1).map;
    assert.doesNotMatch(JSON.stringify(m), /Sam Sample|sam@example/); // the marker keeps hashes only
    const rows = planImport(m, [alex, sam]);
    const r = rows.find((x) => x.card.name === "Sam Sample")!;
    assert.deepEqual([r.status, r.ticked], ["removed", false]);
    assert.equal(listPeople(applyImport(m, rows, T + 2)).length, 1);
    // By UID too, even under a new name.
    let m2: unknown = applyImport(null, planImport(null, [alex]), T);
    m2 = deletePerson(m2, listPeople(m2)[0].id, T + 1).map;
    assert.equal(planImport(m2, [{ ...alex, name: "Someone Else" }])[0].status, "removed");
    const back = applyImport(m2, planImport(m2, [alex]).map((x) => ({ ...x, ticked: true })), T + 2);
    assert.equal(listPeople(back).length, 1);
  });
  it("add by hand, delete with Undo", () => {
    let m: unknown = addPerson(null, "h1", { name: "Pat Placeholder", birthday: { month: 1, day: 9 }, phones: [{ number: "555-0110" }] }, T);
    assert.equal(listPeople(m)[0].source, "hand");
    const { map, old } = deletePerson(m, "h1", T + 1);
    assert.equal(listPeople(map).length, 0);
    m = restorePerson(map, "h1", old!, T + 2);
    assert.equal(listPeople(m)[0].name, "Pat Placeholder");
    // A re-import of a hand-added person keeps what was typed.
    const rows = planImport(m, [{ name: "Pat Placeholder", birthday: { month: 1, day: 9, year: 1990 }, phones: [{ number: "555-0111" }] }]);
    assert.equal(rows[0].id, "h1");
    const p = listPeople(applyImport(m, rows, T + 3))[0];
    assert.deepEqual([p.birthday, p.phones], [{ month: 1, day: 9 }, [{ number: "555-0110" }]]);
  });
});

const person = (id: string, name: string, month: number, day: number, year?: number, fav = false): PersonWithId => ({
  id,
  name,
  birthday: year ? { month, day, year } : { month, day },
  phones: [],
  source: "hand",
  fav,
  created: 0,
  at: 0,
});

describe("ages and ordinals", () => {
  it("ordinals", () => {
    assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111, 112, 30].map(ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "101st", "111th", "112th", "30th"]);
  });
  it("today's line: ordinal age only when the year is known", () => {
    assert.equal(todayLine({ name: "Alex", birthday: { month: 12, day: 17, year: 1996 } }, "2026-12-17"), "Today is Alex\u2019s 30th birthday!");
    assert.equal(todayLine({ name: "Alex", birthday: { month: 12, day: 17 } }, "2026-12-17"), "Today is Alex\u2019s birthday!");
    assert.equal(todayLine({ name: "Chris", birthday: { month: 12, day: 17 } }, "2026-12-17"), "Today is Chris\u2019 birthday!");
  });
  it("age now, before and after the birthday", () => {
    assert.equal(ageNow({ month: 12, day: 18, year: 1996 }, "2026-12-17"), 29);
    assert.equal(ageNow({ month: 12, day: 17, year: 1996 }, "2026-12-17"), 30);
    assert.equal(ageNow({ month: 12, day: 17 }, "2026-12-17"), null);
  });
  it("Feb 29 is Feb 28 in other years", () => {
    assert.equal(birthdayIn({ month: 2, day: 29 }, 2027), "2027-02-28");
    assert.equal(birthdayIn({ month: 2, day: 29 }, 2028), "2028-02-29");
  });
});

describe("dates in the profile zone", () => {
  it("12:30 a.m. on the birthday is today (calendar date, not the 3 a.m. LifeHQ day)", () => {
    const today = todayIn(at("2026-12-17T00:30:00-05:00"), ZONE);
    assert.equal(today, "2026-12-17");
    const s = cardSections([person("a", "Alex", 12, 17, 1996)], today);
    assert.equal(s.today.length, 1);
    assert.equal(todayLine(s.today[0].person, today), "Today is Alex\u2019s 30th birthday!");
  });
  it("the profile zone decides the date, not the device's", () => {
    assert.equal(todayIn(at("2026-12-17T04:30:00Z"), ZONE), "2026-12-16");
    assert.equal(todayIn(at("2026-12-17T04:30:00Z"), "Europe/Madrid"), "2026-12-17");
  });
});

describe("the card", () => {
  const people = [
    person("a", "Ana", 12, 30),
    person("b", "Ben", 1, 2, 1990, true),
    person("c", "Cy", 12, 26),
    person("d", "Di", 1, 10),
    person("e", "Ed", 12, 20),
    person("f", "Flo", 6, 1),
  ];
  it("recent (last 7 days) and upcoming across New Year", () => {
    const s = cardSections(people, "2027-01-01");
    assert.deepEqual(s.recent.map((x) => [x.person.name, x.days]), [["Ana", -2], ["Cy", -6]]);
    assert.deepEqual(s.upcoming.map((x) => [x.person.name, x.date, x.days]), [["Ben", "2027-01-02", 1], ["Di", "2027-01-10", 9], ["Flo", "2027-06-01", 151], ["Ed", "2027-12-20", 353]]);
    // Each person once: Ana and Cy (recent) aren't also a year ahead.
    assert.ok(!s.upcoming.some((x) => ["Ana", "Cy"].includes(x.person.name)));
    assert.equal(cardSections([person("t", "Tia", 1, 1)], "2027-01-01").upcoming.length, 0);
    const dec = cardSections(people, "2026-12-29");
    assert.deepEqual(dec.upcoming.slice(0, 2).map((x) => [x.person.name, x.date]), [["Ana", "2026-12-30"], ["Ben", "2027-01-02"]]);
    assert.deepEqual(dec.recent.map((x) => x.person.name), ["Cy"]);
  });
  const names = (xs: { person: { name: string } }[]) => xs.map((x) => x.person.name);
  it("the card shows at most 4: today's, then 1 recent, then coming up (across New Year)", () => {
    // Jan 1: Ana and Cy recent (Ana most recent), Ben, Di, Flo, Ed coming up.
    const p = cardPicks(cardSections(people, "2027-01-01"));
    assert.deepEqual([names(p.today), names(p.recent), names(p.upcoming), p.moreToday], [[], ["Ana"], ["Ben", "Di", "Flo"], 0]);
    // One today (Jan 2): today, the most recent one, then two coming up.
    const withToday = cardPicks(cardSections([...people, person("g", "Gus", 1, 2)], "2027-01-02"));
    assert.deepEqual([names(withToday.today), names(withToday.recent), names(withToday.upcoming)], [["Ben", "Gus"], ["Ana"], ["Di"]]);
    // Nothing recent: 4 coming up.
    assert.deepEqual(names(cardPicks(cardSections(people, "2026-12-19")).upcoming), ["Ed", "Cy", "Ana", "Ben"]);
  });
  it("more than 4 today: 4 shown (favourites first) and the rest counted", () => {
    const six = ["Uma", "Vic", "Wes", "Xan", "Yul", "Zed"].map((n, i) => person(`t${i}`, n, 3, 5, undefined, n === "Zed"));
    const p = cardPicks(cardSections([...six, person("r", "Rae", 3, 4), person("n", "Nia", 3, 9)], "2027-03-05"));
    assert.deepEqual([names(p.today), p.moreToday, p.recent.length, p.upcoming.length], [["Zed", "Uma", "Vic", "Wes"], 2, 0, 0]);
    // Exactly 4 today: no recent, no coming up, nothing more.
    const four = cardPicks(cardSections([...six.slice(0, 4), person("r", "Rae", 3, 4)], "2027-03-05"));
    assert.deepEqual([four.today.length, four.moreToday, four.recent.length, four.upcoming.length], [4, 0, 0, 0]);
    // 3 today: room for one more, the most recent.
    const three = cardPicks(cardSections([...six.slice(0, 3), person("r", "Rae", 3, 4), person("n", "Nia", 3, 9)], "2027-03-05"));
    assert.deepEqual([names(three.recent), names(three.upcoming)], [["Rae"], []]);
  });
  it("spare height adds people from Coming up only; today stays at 4 with the rest counted", () => {
    const six = ["Uma", "Vic", "Wes", "Xan", "Yul", "Zed"].map((n, i) => person(`t${i}`, n, 3, 5));
    const later = ["Ada", "Bea", "Cal", "Dee", "Eli"].map((n, i) => person(`u${i}`, n, 3, 10 + i));
    const all = cardSections([...six, person("r", "Rae", 3, 4), person("q", "Quin", 3, 2), ...later], "2027-03-05", CARD_FILL_MAX);
    const p = cardPicks(all, 8);
    assert.deepEqual([p.today.length, p.moreToday, names(p.recent), names(p.upcoming)], [4, 2, ["Rae"], ["Ada", "Bea", "Cal"]]);
    assert.equal(cardTotal(all), 4 + 1 + 5);
    // The usual order with nobody today: 1 recent, then coming up, filled to 8 (Ana most recent on Jan 1).
    const jan = cardSections(people, "2027-01-01", CARD_FILL_MAX);
    assert.deepEqual([names(cardPicks(jan, 8).recent), names(cardPicks(jan, 8).upcoming)], [["Ana"], ["Ben", "Di", "Flo", "Ed"]]);
    // Fewer people than room: everyone once.
    assert.equal(cardPicks(jan, 8).upcoming.length + cardPicks(jan, 8).recent.length, cardTotal(jan));
  });
  it("Feb 29 shows on Feb 28 in other years: today, and not in upcoming twice", () => {
    const leap = [person("l", "Leah", 2, 29, 2000)];
    assert.equal(cardSections(leap, "2027-02-28").today.length, 1);
    assert.equal(cardSections(leap, "2027-02-27").upcoming[0].days, 1);
    assert.equal(cardSections(leap, "2028-02-28").today.length, 0);
    assert.equal(cardSections(leap, "2028-02-29").today.length, 1);
  });
  it("relative days", () => {
    assert.deepEqual([0, 1, 3, -1, -4].map(relDays), ["today", "tomorrow", "in 3 days", "yesterday", "4 days ago"]);
  });
});

const setFavPeople = (ps: PersonWithId[], id: string) => ps.map((p) => (p.id === id ? { ...p, fav: true } : p));
describe("the list", () => {
  const people = [person("1", "zoe", 3, 1), person("2", "Ánna", 12, 20, 1980, true), person("3", "Bo", 12, 18)];
  it("sorts by next birthday or name", () => {
    assert.deepEqual(sortPeople(people, "next", "2026-12-17").map((p) => p.name), ["Bo", "Ánna", "zoe"]);
    assert.deepEqual(sortPeople(people, "name", "2026-12-17").map((p) => p.name), ["Ánna", "Bo", "zoe"]);
  });
  it("search (accents ignored) and favourites", () => {
    assert.deepEqual(filterPeople(people, "anna", false).map((p) => p.id), ["2"]);
    assert.deepEqual(filterPeople(people, "", true).map((p) => p.id), ["2"]);
  });
  it("unstarring under the Favourites filter keeps the row while it's kept, and only with the filter", () => {
    const unstarred = people.map((p) => (p.id === "2" ? { ...p, fav: false } : p));
    assert.deepEqual(filterPeople(unstarred, "", true).map((p) => p.id), []);
    assert.deepEqual(filterPeople(unstarred, "", true, new Set(["2"])).map((p) => p.id), ["2"]);
    // Search still applies to kept rows; without the filter everyone shows anyway.
    assert.deepEqual(filterPeople(unstarred, "bo", true, new Set(["2"])).map((p) => p.id), []);
    assert.equal(filterPeople(unstarred, "", false, new Set(["2"])).length, people.length);
    // Undo stars them again: listed with or without the kept set.
    assert.deepEqual(filterPeople(setFavPeople(unstarred, "2"), "", true).map((p) => p.id), ["2"]);
  });
  it("starring writes the person with a newer time, so it wins the per-person merge (sync)", () => {
    const base = addPerson(undefined, "p1", { name: "Alex Example", birthday: { month: 12, day: 17 }, phones: [] }, 1000);
    const mac = setFavourite(base, "p1", true, 2000);
    // The phone still has the old copy: merging either way keeps the star.
    assert.equal(listPeople(mergeItems(mac, base))[0].fav, true);
    assert.equal(listPeople(mergeItems(base, mac))[0].fav, true);
    // Unstarred later on the phone: that wins on both.
    const phone = setFavourite(mergeItems(base, mac), "p1", false, 3000);
    assert.ok(!listPeople(mergeItems(mac, phone))[0].fav);
  });
});

describe("messaging", () => {
  it("sms with the greeting, mailto", () => {
    assert.equal(smsHref("+1 (416) 555-0101", true), "sms:+14165550101&body=Happy%20birthday!");
    assert.equal(smsHref("555-0101", false), "sms:5550101?body=Happy%20birthday!");
    assert.equal(mailtoHref("alex@example.com"), "mailto:alex@example.com?subject=Happy%20birthday!");
  });
});

describe("the favourites' alert", () => {
  const on = readBirthdayNotify({ favourites: { on: true } });
  const none = readDismissedBirthdays(null);
  const people = [person("f", "Fav", 12, 17, 1996, true), person("n", "NotFav", 12, 17)];
  it("off by default; push on by default", () => {
    assert.deepEqual(readBirthdayNotify(undefined), { v: 1, favourites: { on: false, push: true } });
    assert.deepEqual(dueBirthdayAlerts(people, at("2026-12-17T10:00:00-05:00"), ZONE, none, readBirthdayNotify(null)), []);
  });
  it("favourites only, from 8 a.m. in the profile zone", () => {
    assert.deepEqual(dueBirthdayAlerts(people, at("2026-12-17T07:59:00-05:00"), ZONE, none, on), []);
    const due = dueBirthdayAlerts(people, at("2026-12-17T08:00:00-05:00"), ZONE, none, on);
    assert.deepEqual(due.map((a) => [a.id, a.person.name]), [["birthday:f:2026", "Fav"]]);
    assert.equal(due[0].time, at("2026-12-17T08:00:00-05:00"));
    // 8 a.m. Toronto is 2 p.m. Madrid: at 9 a.m. Madrid (3 a.m. Toronto) it's not time yet.
    assert.deepEqual(dueBirthdayAlerts(people, at("2026-12-17T09:00:00+01:00"), ZONE, none, on), []);
  });
  it("a late first open that day still shows it; the next day doesn't", () => {
    assert.equal(dueBirthdayAlerts(people, at("2026-12-17T22:45:00-05:00"), ZONE, none, on).length, 1);
    assert.equal(dueBirthdayAlerts(people, at("2026-12-18T09:00:00-05:00"), ZONE, none, on).length, 0);
  });
  it("Feb 29 favourites alert on Feb 28 in other years", () => {
    const leap = [person("l", "Leah", 2, 29, 2000, true)];
    assert.deepEqual(dueBirthdayAlerts(leap, at("2027-02-28T09:00:00-05:00"), ZONE, none, on).map((a) => a.id), ["birthday:l:2027"]);
    assert.equal(dueBirthdayAlerts(leap, at("2028-02-28T09:00:00-05:00"), ZONE, none, on).length, 0);
    assert.equal(dueBirthdayAlerts(leap, at("2028-02-29T09:00:00-05:00"), ZONE, none, on).length, 1);
  });
  it("closing hides it everywhere; the record is pruned after 2 days", () => {
    const t = at("2026-12-17T09:00:00-05:00");
    const d = dismissBirthdays(null, ["birthday:f:2026"], t);
    assert.deepEqual(dueBirthdayAlerts(people, t + 60_000, ZONE, d, on), []);
    assert.deepEqual(Object.keys(dismissBirthdays(d, ["x"], t + 3 * 86_400_000).dismissed), ["x"]);
  });
  it("instantAt across DST", () => {
    assert.equal(instantAt("2026-07-01", 8, ZONE), at("2026-07-01T08:00:00-04:00"));
    assert.equal(instantAt("2026-03-08", 8, ZONE), at("2026-03-08T08:00:00-04:00"));
  });
});
