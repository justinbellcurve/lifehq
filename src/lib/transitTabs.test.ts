// Transit tabs, on made-up services and stations. Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addableTabs, addTab, currentTab, migrateTransit, moveTab, removeTab, renameTab, updateTab, visibleTabs } from "./transitTabs.ts";

const SERVICES = ["trains", "buses"]; // "buses" is a fake second service
const ids = (s: ReturnType<typeof migrateTransit>) => visibleTabs(s, SERVICES).map((t) => t.id);

describe("migration", () => {
  it("moves the old single set into the trains tab without losing anything", () => {
    const v1 = { home: "x:A", view: "x:A>x:B", favorites: [{ from: "x:A", to: "x:B" }, { from: "x:B", to: "x:C" }] };
    const s = migrateTransit(v1, SERVICES);
    assert.deepEqual(s.byTab.trains, v1);
    assert.deepEqual(ids(s), ["trains", "buses"]);
  });
  it("starts empty with nothing saved", () => {
    const s = migrateTransit(null, ["trains"]);
    assert.deepEqual(s, { v: 2, tabs: [{ id: "trains" }], byTab: {} });
  });
  it("drops broken favourites, keeps v2 as saved and appends new services", () => {
    const s = migrateTransit(
      { v: 2, tabs: [{ id: "trains", label: " Commute " }, { id: "gone", hidden: true }], byTab: { trains: { favorites: [{ from: "a", to: "a" }, { from: "a", to: "b" }, 3] } } },
      SERVICES,
    );
    assert.deepEqual(s.tabs, [{ id: "trains", label: "Commute" }, { id: "gone", hidden: true }, { id: "buses" }]);
    assert.deepEqual(s.byTab.trains.favorites, [{ from: "a", to: "b" }]);
    assert.deepEqual(ids(s), ["trains", "buses"], "an unknown service is kept but not shown");
  });
});

describe("tab changes", () => {
  const base = migrateTransit({ home: "x:A" }, SERVICES);

  it("can't remove the last tab", () => {
    const one = removeTab(base, "buses", SERVICES);
    assert.deepEqual(ids(one), ["trains"]);
    assert.equal(removeTab(one, "trains", SERVICES), one);
  });

  it("removing keeps the tab's settings and name; adding it back restores them", () => {
    let s = renameTab(base, "trains", "Commute");
    s = updateTab(s, "trains", { favorites: [{ from: "x:A", to: "x:B" }], view: "nearest" });
    s = removeTab(s, "trains", SERVICES);
    assert.deepEqual(ids(s), ["buses"]);
    assert.deepEqual(addableTabs(s, SERVICES), ["trains"]);
    assert.equal(s.byTab.trains.home, "x:A", "settings stay while removed");
    // Long after Undo is gone: the saved copy round-trips through migration, then the service comes back.
    s = addTab(migrateTransit(JSON.parse(JSON.stringify(s)), SERVICES), "trains");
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
