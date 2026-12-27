import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import SensorInsightsChart from "./SensorInsightsChart";
import { fetchIntervalData } from "../../api/fetchHistoryData";
import { fetchSnapshotChart, reportFilename } from "./reportSnapshot";
import { motion } from "framer-motion";
import {
  FaLightbulb,
  FaChartLine,
  FaClipboardCheck,
  FaExclamationTriangle,
  FaChartArea,
  FaCheckCircle
} from "react-icons/fa";

import "./AiAssistant.scss";

const ReportDisplay = ({ snapshot }) => {
  const { analytics: { report, alias }, uid, range, start, end } = snapshot;
  const reportRef = useRef(null);
  const capture = useRef(false);
  const [chart, setChart] = useState({ status: "loading", rows: [] });
  const [saving, setSaving] = useState(false);
  const [exportError, setExportError] = useState("");

  useEffect(() => {
    let active = true;
    fetchSnapshotChart(snapshot, fetchIntervalData).then(
      (rows) => { if (active) setChart({ status: "ready", rows }); },
      () => { if (active) setChart({ status: "error", rows: [] }); }
    );
    return () => { active = false; };
  }, [snapshot]);

  const handleDownloadPDF = async () => {
    const input = reportRef.current;
    if (!input?.isConnected || chart.status !== "ready" || capture.current) return;

    capture.current = true;
    setSaving(true);
    setExportError("");
    try {
      const canvas = await html2canvas(input, {
        scale: 2,
        useCORS: true,
        backgroundColor: "#ffffff",
      });
      if (reportRef.current !== input || !input.isConnected) return;

      const imgData = canvas.toDataURL("image/png");
      const pdf = new jsPDF("p", "mm", "a4");
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const imgHeight = (canvas.height * pageWidth) / canvas.width;

      pdf.addImage(imgData, "PNG", 0, 0, pageWidth, imgHeight);
      for (let offset = pageHeight; offset < imgHeight; offset += pageHeight) {
        pdf.addPage();
        pdf.addImage(imgData, "PNG", 0, -offset, pageWidth, imgHeight);
      }
      pdf.save(reportFilename(snapshot));
    } catch {
      if (reportRef.current === input) setExportError("Could not download the PDF. Please try again.");
    } finally {
      capture.current = false;
      if (reportRef.current === input) setSaving(false);
    }
  };

  const iconMap = {
    insights: <FaLightbulb style={{ marginRight: "8px", color: "#10b981" }} />,
    prediction: <FaChartLine style={{ marginRight: "8px", color: "#10b981" }} />,
    recommendations: <FaClipboardCheck style={{ marginRight: "8px", color: "#10b981" }} />,
    drawbacks: <FaExclamationTriangle style={{ marginRight: "8px", color: "#f59e0b" }} />,
    trend_summary: <FaChartArea style={{ marginRight: "8px", color: "#10b981" }} />,
  };

  return (
    <motion.div
      className="report-section"
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6 }}
    >
      <div className="report-header">
        <h3>📊 Grobo AI Report</h3>
        <button className="download-btn" onClick={handleDownloadPDF} disabled={chart.status !== "ready" || saving}>
          {saving ? "Preparing PDF…" : "Download PDF"}
        </button>
      </div>

      {exportError && <p role="alert">{exportError}</p>}
      <div className="report-content" ref={reportRef}>
        <h4>{alias || uid} ({uid})</h4>
        <p>{start.replace("T", " ").slice(0, 16)} to {end.replace("T", " ").slice(0, 16)} (UTC)</p>
        {["insights", "prediction", "recommendations", "drawbacks", "trend_summary"].map(
          (key) => (
            <div key={key} className="report-block">
              <h4>
                {iconMap[key]}
                {key.replace("_", " ").replace(/^\w/, (c) => c.toUpperCase())}
              </h4>
              <p>{report[key]}</p>
            </div>
          )
        )}

        <div className="report-block success">
          <h4>
            <FaCheckCircle style={{ marginRight: "8px", color: "#16a34a" }} />
            Success %
          </h4>
          <p>{report.success_percentage}</p>
        </div>

        {chart.status === "loading" && <p role="status">Loading charts for this period…</p>}
        {chart.status === "error" && <p role="alert">Charts could not load. Select the device again to retry.</p>}
        {chart.status === "ready" && (
          <SensorInsightsChart rows={chart.rows} optimalRanges={report.sensor_optimal} showHourly={range === "7d"} />
        )}
      </div>
    </motion.div>
  );
};

ReportDisplay.propTypes = {
  snapshot: PropTypes.shape({
    uid: PropTypes.string.isRequired,
    range: PropTypes.string.isRequired,
    start: PropTypes.string.isRequired,
    end: PropTypes.string.isRequired,
    analytics: PropTypes.shape({
      alias: PropTypes.string,
      report: PropTypes.object.isRequired,
    }).isRequired,
  }).isRequired,
};

export default ReportDisplay;
