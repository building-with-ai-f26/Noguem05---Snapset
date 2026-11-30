// Checks how SnapSet reads the AI's reply. Uses made-up replies: no API calls, no cost.
const test = require("node:test");
const assert = require("node:assert");
const { parseIdentification, machineFromLabel } = require("../server.js");

// A full reply in the shape the AI is forced to use
const reply = (fields) =>
  JSON.stringify({ label_text: "", is_gym_machine: true, machine: "unknown", confident: false, top3: [], ...fields });

test("a confident known machine comes back with its muscle group", () => {
  const r = parseIdentification(reply({ machine: "Lat Pulldown", confident: true }));
  assert.strictEqual(r.machine, "Lat Pulldown");
  assert.strictEqual(r.muscleGroup, "Back (lats), biceps");
});

test("JSON wrapped in ``` fences still works", () => {
  assert.strictEqual(parseIdentification("```json\n" + reply({ machine: "Leg Press", confident: true }) + "\n```").machine, "Leg Press");
});

test("a readable label wins, even over the AI's own pick", () => {
  // The real mistake from the gym test: an abdominal crunch called "Seated Row"
  const r = parseIdentification(reply({ label_text: "ABDOMINAL CRUNCH", machine: "Seated Row", confident: true }));
  assert.strictEqual(r.machine, "Abdominal Crunch");
});

test("not confident = no answer, just up to 3 suggestions, no repeats", () => {
  const r = parseIdentification(reply({ machine: "Seated Row", top3: ["Seated Row", "Triceps Extension", "Biceps Curl", "Leg Press"] }));
  assert.strictEqual(r.machine, null);
  assert.deepStrictEqual(r.suggestions, ["Seated Row", "Triceps Extension", "Biceps Curl"]);
});

test("not a gym machine is reported as such, with no suggestions", () => {
  const r = parseIdentification(reply({ is_gym_machine: false, top3: ["Leg Press"] }));
  assert.strictEqual(r.notMachine, true);
  assert.strictEqual(r.machine, null);
  assert.deepStrictEqual(r.suggestions, []);
});

test("'unknown', unlisted machines, or garbage all mean 'not sure'", () => {
  const bad = [reply({ machine: "unknown" }), reply({ machine: "Treadmill", confident: true }), '{"machine":"Lat Pulldown"}',
    "It's a leg press!", "", "null", undefined];
  for (const text of bad) assert.strictEqual(parseIdentification(text).machine, null, `reply: ${text}`);
});

test("unlisted names in top3 are dropped", () => {
  assert.deepStrictEqual(parseIdentification(reply({ top3: ["Treadmill", "constructor", "Leg Press"] })).suggestions, ["Leg Press"]);
});

test("labels from the real gym photos match the right machine", () => {
  const labels = {
    "BACK EXTENSION": "Back Extension", "BICEPS CURL": "Biceps Curl", "ARM CURL": "Biceps Curl",
    "TRICEPS PRESS": "Triceps Press", "TRICEPS EXTENSION": "Triceps Extension", "ROTARY TORSO": "Rotary Torso",
    "Abdominal": "Abdominal Crunch", "ABDOMINAL CRUNCH": "Abdominal Crunch", "LAT PULLDOWN": "Lat Pulldown",
    "SEATED LEG CURL": "Seated Leg Curl", "LEG EXTENSION": "Leg Extension", "DIP ASSIST / CHIN ASSIST": "Dip/Chin Assist",
    "Calf Extension": "Calf Extension",
  };
  for (const [label, machine] of Object.entries(labels)) assert.strictEqual(machineFromLabel(label), machine, label);
});

test("labels that don't name a machine match nothing", () => {
  for (const label of ["", "EXTENSION", "planet fitness", "MATRIX", "judgement free zone", "abc"]) {
    assert.strictEqual(machineFromLabel(label), null, label);
  }
});
