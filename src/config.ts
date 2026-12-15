// Personal settings that are safe to commit (no private data here).
// Private data (check-ins, trips, weigh-ins) lives in storage, never in code.
export const config = {
  name: "Justin",
  home: {
    city: "Mississauga",
    latitude: 43.589,
    longitude: -79.644,
    timezone: "America/Toronto",
  },
  /** Default home airports (until set in the menu): trips start and end here. */
  homeAirports: ["YYZ", "YTZ"],
};
