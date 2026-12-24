import assert from "node:assert/strict";
import test from "node:test";
import {
  fetchSnapshotChart,
  loadLatestReport,
  reportFilename,
} from "../src/components/aiAssistant/reportSnapshot.js";

const start = "2026-11-24T06:30:00.000Z";
const end = "2026-12-24T06:30:00.000Z";
const response = (uid, range) => ({
  uid,
  period: { range, start, end },
  report: { insights: `Report for ${uid}/${range}` },
});

function fixture() {
  const requests = [];
  const sequence = { current: 0 };
  let state;
  return {
    requests, sequence,
    get state() { return state; },
    run(uid, range) {
      return loadLatestReport(sequence, {
        uid, range,
        fetch: () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
        update: (next) => { state = next; },
      });
    },
  };
}

test("a late seven-day response cannot replace the current one-month report or filename", async () => {
  const f = fixture();
  const first = f.run("A", "7d");
  const latest = f.run("B", "1m");
  f.requests[1].resolve(response("B", "1m"));
  await latest;
  f.requests[0].resolve(response("A", "7d"));
  await first;
  assert.equal(f.state.snapshot.analytics.report.insights, "Report for B/1m");
  assert.equal(reportFilename(f.state.snapshot), "Grobo_Report_B_1m_2026-11-24_2026-12-24.pdf");
});

test("a stale error cannot clear the current loading state", async () => {
  const f = fixture();
  const first = f.run("A", "7d");
  const latest = f.run("B", "1m");
  f.requests[0].reject(new Error("old error"));
  await first;
  assert.deepEqual(f.state, { loading: true, snapshot: null, error: "" });
  f.requests[1].resolve(response("B", "1m"));
  await latest;
  assert.equal(f.state.snapshot.uid, "B");
});

test("an old same-device period and an unmounted request cannot publish", async () => {
  const f = fixture();
  const first = f.run("B", "7d");
  const latest = f.run("B", "1m");
  f.requests[0].resolve(response("B", "7d"));
  await first;
  assert.deepEqual(f.state, { loading: true, snapshot: null, error: "" });
  ++f.sequence.current;
  f.requests[1].resolve(response("B", "1m"));
  await latest;
  assert.deepEqual(f.state, { loading: true, snapshot: null, error: "" });
});

test("a response for the wrong device or period never becomes exportable", async () => {
  for (const result of [response("A", "1m"), response("B", "7d")]) {
    const f = fixture();
    const request = f.run("B", "1m");
    f.requests[0].resolve(result);
    await request;
    assert.equal(f.state.snapshot, null);
    assert.equal(f.state.loading, false);
    assert.notEqual(f.state.error, "");
  }
});

test("chart uses the report device and exact one-month bounds, including both endpoints", async () => {
  const valid = [start, "2026-12-01T00:00:00.000Z", end];
  const rows = await fetchSnapshotChart({ uid: "B", start, end }, (...args) => {
    assert.deepEqual(args, ["B", start, end, 60]);
    return ["2026-11-24T06:29:59.999Z", ...valid, "2026-12-24T06:30:00.001Z", "invalid"]
      .map((timestamp) => ({ timestamp }));
  });
  assert.deepEqual(rows.map((row) => row.timestamp), valid);
});

test("distinguishes no-data from an unexpected chart request failure", async () => {
  const snapshot = { uid: "B", start, end };
  const fail = (status, message) => async () => {
    throw { response: { status, data: { error: { message } } } };
  };
  assert.deepEqual(await fetchSnapshotChart(snapshot, fail(404, "No data found in given interval.")), []);
  await assert.rejects(fetchSnapshotChart(snapshot, fail(404, "Route not found")));
  await assert.rejects(fetchSnapshotChart(snapshot, fail(500, "No data found in given interval.")));
});
