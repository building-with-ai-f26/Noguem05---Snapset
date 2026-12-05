// Run with: npm test
const test = require("node:test");
const assert = require("node:assert");
const { historyFor, workoutSummary } = require("../server.js");

const set = (machine, date, reps, weight) => ({ machine, date, sets: 1, reps, weight });
// Saving, editing and deleting are tested through the real server in storage.test.js

test("history groups sets by day, newest first, with the top weight of each day", () => {
  const logs = [
    set("Leg Press", "2026-11-01", 10, 180),
    set("Leg Press", "2026-11-01", 8, 190),
    set("Chest Press", "2026-11-02", 8, 90),
    set("Leg Press", "2026-11-05", 10, 200),
  ];
  const history = historyFor("Leg Press", logs);
  assert.deepStrictEqual(history.map((s) => [s.date, s.sets.length, s.topWeight]), [
    ["2026-11-05", 1, 200],
    ["2026-11-01", 2, 190],
  ]);
  assert.deepStrictEqual(historyFor("Seated Row", logs), []);
});

test("workout summary: machines, total sets, and weight increases vs the previous session", () => {
  const logs = [
    // Previous sessions
    set("Leg Press", "2026-11-01", 10, 150), // older session, ignored
    set("Leg Press", "2026-11-10", 10, 180),
    set("Chest Press", "2026-11-10", 8, 90),
    { machine: "Seated Row", date: "2026-11-10", sets: 3, reps: 10, weight: 70 }, // pre-Build-2 entry
    // Today
    set("Leg Press", "2026-11-14", 10, 180),
    set("Leg Press", "2026-11-14", 8, 190), // up from 180
    set("Chest Press", "2026-11-14", 8, 90), // same as last time
    set("Seated Row", "2026-11-14", 10, 65), // down
    set("Shoulder Press", "2026-11-14", 10, 40), // first time ever: no comparison
  ];
  assert.deepStrictEqual(workoutSummary(logs, "2026-11-14"), {
    date: "2026-11-14",
    machines: ["Leg Press", "Chest Press", "Seated Row", "Shoulder Press"],
    totalSets: 5,
    increases: [{ machine: "Leg Press", from: 180, to: 190 }],
    personalBests: [{ machine: "Leg Press", from: 180, to: 190 }],
  });
});

test("old multi-set entries count every set in the total", () => {
  const logs = [{ machine: "Leg Press", date: "2026-11-14", sets: 3, reps: 10, weight: 180 }, set("Leg Press", "2026-11-14", 10, 180)];
  assert.strictEqual(workoutSummary(logs, "2026-11-14").totalSets, 4);
});

test("an empty day gives an empty summary", () => {
  assert.deepStrictEqual(workoutSummary([], "2026-11-14"), { date: "2026-11-14", machines: [], totalSets: 0, increases: [], personalBests: [] });
});

test("CSV export: header, set numbers per machine per day, old multi-set entries, Excel-safe", () => {
  const { logsToCsv } = require("../server.js");
  const csv = logsToCsv([
    set("Leg Press", "2026-11-01", 10, 180),
    set("Leg Press", "2026-11-01", 8, 190),
    set("Chest Press", "2026-11-01", 8, 92.5),
    { machine: "Seated Row", date: "2026-11-01", sets: 3, reps: 10, weight: 70 }, // pre-Build-2 entry
    set("Leg Press", "2026-11-02", 10, 200), // a new day starts again at set 1
    set('=HYPERLINK("x"), "y"', "2026-11-02", 1, 1), // can't happen (machines are a fixed list), but stays plain text
  ]);
  assert.ok(csv.startsWith("﻿"), "starts with a BOM so Excel reads UTF-8");
  assert.deepStrictEqual(csv.slice(1).split("\r\n"), [
    "Date,Machine,Set,Reps,Weight (lb)",
    "2026-11-01,Leg Press,1,10,180",
    "2026-11-01,Leg Press,2,8,190",
    "2026-11-01,Chest Press,1,8,92.5",
    "2026-11-01,Seated Row,1-3,10,70",
    "2026-11-02,Leg Press,1,10,200",
    `2026-11-02,"'=HYPERLINK(""x""), ""y""",1,1,1`,
    "",
  ]);
  assert.strictEqual(logsToCsv([]), "﻿Date,Machine,Set,Reps,Weight (lb)\r\n");
});

test("a personal best beats EVERY earlier session, not just the last one", () => {
  const logs = [
    set("Leg Press", "2026-10-01", 10, 220), // old record
    set("Leg Press", "2026-11-10", 10, 180),
    set("Leg Press", "2026-11-14", 10, 200), // up vs last time, but not a PB
    set("Chest Press", "2026-11-10", 8, 90),
    set("Chest Press", "2026-11-14", 8, 95), // up AND a PB
  ];
  const s = workoutSummary(logs, "2026-11-14");
  assert.deepStrictEqual(s.increases.map((i) => i.machine), ["Leg Press", "Chest Press"]);
  assert.deepStrictEqual(s.personalBests, [{ machine: "Chest Press", from: 90, to: 95 }]);
});

test("weeks run Monday to Sunday, across month and year ends", () => {
  const { weekOf } = require("../server.js");
  assert.deepStrictEqual(weekOf("2026-12-05"), { start: "2026-11-30", end: "2026-12-06" }); // Saturday
  assert.deepStrictEqual(weekOf("2026-11-30"), { start: "2026-11-30", end: "2026-12-06" }); // Monday
  assert.deepStrictEqual(weekOf("2026-12-06"), { start: "2026-11-30", end: "2026-12-06" }); // Sunday
  assert.deepStrictEqual(weekOf("2027-01-01"), { start: "2026-12-28", end: "2027-01-03" });
});

test("this week: workouts, total sets, personal bests, and the machines I've logged", () => {
  const { progress } = require("../server.js");
  const logs = [
    set("Leg Press", "2026-11-20", 10, 180), // last week
    set("Seated Row", "2026-11-20", 10, 70),
    set("Leg Press", "2026-11-29", 10, 185), // Sunday: still last week
    set("Leg Press", "2026-11-30", 10, 190), // Monday
    set("Leg Press", "2026-12-03", 10, 200),
    set("Leg Press", "2026-12-03", 8, 200),
    set("Seated Row", "2026-12-03", 10, 65), // down: no PB
    set("Chest Press", "2026-12-05", 8, 90), // first time: no PB
    { machine: "Chest Press", date: "2026-12-05", sets: 3, reps: 8, weight: 90 },
  ];
  assert.deepStrictEqual(progress(logs, "2026-12-05"), {
    machines: ["Chest Press", "Seated Row", "Leg Press"], // most recently logged first (Row came after Leg Press on Thursday)
    week: {
      start: "2026-11-30", end: "2026-12-06",
      workouts: 3, // Mon, Thu, Sat
      totalSets: 8,
      personalBests: [{ machine: "Leg Press", from: 185, to: 200 }],
    },
  });
  // First time on a machine early in the week, beaten later the same week: that's a PB too,
  // so "This week" agrees with the "Finish workout" summary
  const newMachine = [set("Leg Extension", "2026-12-02", 12, 70), set("Leg Extension", "2026-12-05", 12, 75)];
  assert.deepStrictEqual(progress(newMachine, "2026-12-05").week.personalBests, [{ machine: "Leg Extension", from: 70, to: 75 }]);
  assert.deepStrictEqual(progress([], "2026-12-05").week,
    { start: "2026-11-30", end: "2026-12-06", workouts: 0, totalSets: 0, personalBests: [] });
});
