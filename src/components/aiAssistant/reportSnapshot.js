// Keep results tied to the request that produced them, not to live UI state.
export async function loadLatestReport(sequence, { uid, range, fetch, update }) {
  const id = ++sequence.current;
  update({ loading: true, snapshot: null, error: "" });

  try {
    const analytics = await fetch(uid, range);
    if (id !== sequence.current) return;
    const start = new Date(analytics?.period?.start);
    const end = new Date(analytics?.period?.end);
    if (
      analytics?.uid !== uid || analytics?.period?.range !== range ||
      !analytics?.period?.start || !analytics?.period?.end ||
      !Number.isFinite(+start) || !Number.isFinite(+end) || end < start ||
      !analytics.report
    ) {
      throw new Error("Report response does not match the selected device and period.");
    }

    update({
      loading: false,
      snapshot: { id, uid, range, analytics, start: start.toISOString(), end: end.toISOString() },
      error: "",
    });
  } catch (error) {
    if (id !== sequence.current) return;
    update({
      loading: false,
      snapshot: null,
      error: error?.response?.data?.error?.message ||
        "Unable to generate a report for this device and period. Please try again.",
    });
  }
}

export async function fetchSnapshotChart({ uid, start, end }, fetchIntervalData) {
  try {
    const rows = await fetchIntervalData(uid, start, end, 60);
    return rows.filter(({ timestamp }) => {
      const time = Date.parse(timestamp);
      return time >= Date.parse(start) && time <= Date.parse(end);
    });
  } catch (error) {
    if (
      error?.response?.status === 404 &&
      error?.response?.data?.error?.message === "No data found in given interval."
    ) return [];
    throw error;
  }
}

export function reportFilename({ uid, range, start, end }) {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `Grobo_Report_${safeUid}_${range}_${start.slice(0, 10)}_${end.slice(0, 10)}.pdf`;
}
