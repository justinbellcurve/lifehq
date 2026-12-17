// Transit tabs, on made-up services and stations. Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addableTabs, addStop, addTab, currentTab, migrateTransit, moveTab, removeStop, removeTab, renameStop, renameTab, reorderStops, reorderTabs, servicesByRegion, updateTab, visibleTabs } from "./transitTabs.ts";

const SERVICES = ["trains", "buses"]; // "buses" is a fake second service
const mig = (raw: unknown) => migrateTransit(raw);
const ids = (s: ReturnType<typeof migrateTransit>) => visibleTabs(s, SERVICES).map((t) => t.id);

describe("migration", () => {
  it("keeps the old single set as the Trains tab, without losing anything", () => {
    const v1 = { home: "x:A", view: "x:A>x:B", favorites: [{ from: "x:A", to: "x:B" }, { from: "x:B", to: "x:C" }] };
    const s = mig(v1);
    assert.deepEqual(s.byTab.trains, v1);
    assert.deepEqual(ids(s), ["trains"], "the Trains tab is there, and nothing else is added");
  });
  it("keeps the Trains tab even for empty v1 settings", () => {
    assert.deepEqual(ids(mig({})), ["trains"]);
  });
  it("starts with no tabs when nothing is saved", () => {
    assert.deepEqual(mig(null), { v: 2, tabs: [], byTab: {} });
    assert.deepEqual(mig(undefined).tabs, []);
  });
  it("keeps v2 exactly as saved; never adds new services on its own", () => {
    const s = mig({ v: 2, tabs: [{ id: "trains", label: " Commute " }, { id: "gone", hidden: true }], byTab: { trains: { favorites: [{ from: "a", to: "a" }, { from: "a", to: "b" }, 3] } } });
    assert.deepEqual(s.tabs, [{ id: "trains", label: "Commute" }, { id: "gone", hidden: true }]);
    assert.deepEqual(s.byTab.trains.favorites, [{ from: "a", to: "b" }]);
    assert.deepEqual(ids(s), ["trains"], "buses isn't added; an unknown service is kept but not shown");
    assert.deepEqual(addableTabs(s, SERVICES), ["buses"]);
  });
});

describe("tab changes", () => {
  const base = addTab(mig({ home: "x:A" }), "buses");

  it("adds services in the order added; the first is the default on a new device", () => {
    const s = addTab(addTab(mig(null), "buses"), "trains");
    assert.deepEqual(ids(s), ["buses", "trains"]);
    assert.equal(currentTab(s, SERVICES, null), "buses");
  });

  it("can remove the last tab (back to empty), and add it back", () => {
    const none = removeTab(removeTab(base, "buses", SERVICES), "trains", SERVICES);
    assert.deepEqual(ids(none), []);
    assert.equal(currentTab(none, SERVICES, "trains"), null);
    const back = addTab(none, "trains");
    assert.deepEqual(ids(back), ["trains"]);
    assert.equal(back.byTab.trains.home, "x:A");
  });

  it("reorders by a drop; hidden tabs keep their slots", () => {
    const three = { ...base, tabs: [...base.tabs, { id: "gone", hidden: true as const }] };
    const s = reorderTabs(three, ["buses", "trains"], SERVICES);
    assert.deepEqual(s.tabs.map((t) => t.id), ["buses", "trains", "gone"]);
    assert.equal(reorderTabs(three, ["buses"], SERVICES), three, "an incomplete order is ignored");
  });

  it("removing keeps the tab's settings and name; adding it back restores them", () => {
    let s = renameTab(base, "trains", "Commute");
    s = updateTab(s, "trains", { favorites: [{ from: "x:A", to: "x:B" }], view: "nearest" });
    s = removeTab(s, "trains", SERVICES);
    assert.deepEqual(ids(s), ["buses"]);
    assert.deepEqual(addableTabs(s, SERVICES), ["trains"]);
    assert.equal(s.byTab.trains.home, "x:A", "settings stay while removed");
    // Long after Undo is gone: the saved copy round-trips through migration, then the service comes back.
    s = addTab(mig(JSON.parse(JSON.stringify(s))), "trains");
    assert.deepEqual(ids(s), ["buses", "trains"], "added back at the end");
    assert.equal(s.tabs.find((t) => t.id === "trains")?.label, "Commute");
    assert.deepEqual(s.byTab.trains, { home: "x:A", favorites: [{ from: "x:A", to: "x:B" }], view: "nearest" });
  });

  it("reorders among shown tabs only", () => {
    const s = moveTab(base, "buses", -1, SERVICES);
    assert.deepEqual(ids(s), ["buses", "trains"]);
    assert.equal(moveTab(s, "buses", -1, SERVICES), s, "already first");
  });

  it("renaming changes only the label; empty goes back to the default", () => {
    const s = renameTab(base, "buses", "  Weekend  ");
    assert.equal(s.tabs.find((t) => t.id === "buses")?.label, "Weekend");
    assert.deepEqual(s.byTab, base.byTab);
    assert.equal("label" in renameTab(s, "buses", " ").tabs.find((t) => t.id === "buses")!, false);
  });

  it("each tab keeps its own settings", () => {
    const s = updateTab(updateTab(base, "buses", { home: "y:Q" }), "trains", { home: undefined, view: "nearest" });
    assert.deepEqual(s.byTab, { trains: { view: "nearest" }, buses: { home: "y:Q" } });
  });

  it("opens the tab last used on this device, else the first", () => {
    assert.equal(currentTab(base, SERVICES, "buses"), "buses");
    assert.equal(currentTab(base, SERVICES, "nope"), "trains");
    assert.equal(currentTab(removeTab(base, "buses", SERVICES), SERVICES, "buses"), "trains");
  });
});

describe("Add transit regions", () => {
  it("groups services under their region, in registry order, only regions with a service", () => {
    const on = { country: "Canada", area: "Ontario" };
    const qc = { country: "Canada", area: "Quebec" };
    const g = servicesByRegion([{ id: "a", region: on }, { id: "b", region: qc }, { id: "c", region: on }]);
    assert.deepEqual(g.map((x) => [x.region, x.services.map((s) => s.id)]), [["Ontario, Canada", ["a", "c"]], ["Quebec, Canada", ["b"]]]);
    assert.deepEqual(servicesByRegion([]), []);
  });

  it("puts a country-wide service above that country's provinces, wherever it is in the registry", () => {
    const on = { country: "Canada", area: "Ontario" };
    const ca = { country: "Canada" };
    const ny = { country: "United States", area: "New York" };
    const g = servicesByRegion([{ id: "go", region: on }, { id: "nyc", region: ny }, { id: "ttc", region: on }, { id: "via", region: ca }]);
    assert.deepEqual(g.map((x) => [x.region, x.services.map((s) => s.id)]), [["Canada-wide", ["via"]], ["Ontario, Canada", ["go", "ttc"]], ["New York, United States", ["nyc"]]]);
  });
});

describe("saved stops (bus tabs)", () => {
  it("reads saved stops, dropping duplicates and junk", () => {
    const s = migrateTransit({ v: 2, tabs: [{ id: "bus" }], byTab: { bus: { stops: [{ id: "x:1", name: " Work " }, { id: "x:1" }, { id: "" }, "x:2", { id: "x:3", name: "  " }] } } });
    assert.deepEqual(s.byTab.bus.stops, [{ id: "x:1", name: "Work" }, { id: "x:3" }]);
  });

  it("adds once, renames (empty = the stop's own name), removes and reorders", () => {
    let stops = addStop(addStop(addStop([], "x:1"), "x:2"), "x:1");
    assert.deepEqual(stops, [{ id: "x:1" }, { id: "x:2" }]);
    stops = renameStop(stops, "x:2", "  Gym ");
    assert.deepEqual(stops[1], { id: "x:2", name: "Gym" });
    assert.deepEqual(renameStop(stops, "x:2", " ")[1], { id: "x:2" });
    assert.deepEqual(reorderStops(stops, ["x:2", "x:1"]).map((s) => s.id), ["x:2", "x:1"]);
    assert.deepEqual(reorderStops(stops, ["x:2"]).map((s) => s.id), ["x:1", "x:2"]);
    assert.deepEqual(removeStop(stops, "x:1"), [{ id: "x:2", name: "Gym" }]);
  });

  it("keeps saved stops when a tab is removed and added back", () => {
    const s = updateTab(addTab(migrateTransit(null), "bus"), "bus", { stops: [{ id: "x:1" }] });
    const back = addTab(removeTab(s, "bus", ["bus"]), "bus");
    assert.deepEqual(back.byTab.bus.stops, [{ id: "x:1" }]);
  });
});
