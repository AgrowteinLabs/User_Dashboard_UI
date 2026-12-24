import { useEffect, useState, useContext, useRef } from "react";
import axios from "axios";
import { motion } from "framer-motion";
import fetchProducts from "../../api/fetchProducts";
import ProductCard from "./ProductCard";
import ReportDisplay from "./ReportDisplay";
import { loadLatestReport } from "./reportSnapshot";
import "./AiAssistant.scss";
import { UserContext } from "../../context/UserContext";
import GroboLogo from "./GroboLogo";
import groboLogo from "../../assets/images/grobo-logo.png";
import { MdAnalytics, MdSensors } from "react-icons/md";

const RANGE_OPTIONS = [
  { key: "7d", label: "7 Days" },
  { key: "1m", label: "1 Month" },
  { key: "3m", label: "3 Months" },
];

const AiAssistantPage = () => {
  useContext(UserContext);
  const [products, setProducts] = useState([]);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [range, setRange] = useState("7d");
  const requestSequence = useRef(0);
  const [{ loading: loadingReport, snapshot, error: reportError }, setReportState] =
    useState({ loading: false, snapshot: null, error: "" });
  const [productsError, setProductsError] = useState("");
  const activeSnapshot = snapshot?.uid === selectedProduct && snapshot.range === range
    ? snapshot
    : null;
  const analytics = activeSnapshot?.analytics;
  const error = reportError || productsError;

  useEffect(() => {
    let active = true;
    const sequence = requestSequence;
    const getProducts = async () => {
      try {
        const result = await fetchProducts();
        if (active) setProducts(result || []);
      } catch (err) {
        console.error("Failed to fetch products:", err);
        if (active) setProductsError("Unable to load your products. Please try again later.");
      }
    };

    getProducts();
    return () => {
      active = false;
      sequence.current += 1;
    };
  }, []);

  const generateReport = (uid, targetRange = range) => {
    setSelectedProduct(uid);

    return loadLatestReport(requestSequence, {
      uid,
      range: targetRange,
      update: setReportState,
      fetch: async (requestUid, requestRange) => {
        const token =
          localStorage.getItem("accessToken") || localStorage.getItem("token");
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        const res = await axios.get(
          `${import.meta.env.VITE_REACT_APP_API_URL}/api/v1/products/${encodeURIComponent(requestUid)}/analytics`,
          { params: { range: requestRange }, headers, withCredentials: true }
        );
        return res.data?.analytics;
      },
    });
  };

  const handleRangeChange = (nextRange) => {
    setRange(nextRange);
    if (selectedProduct) {
      generateReport(selectedProduct, nextRange);
    }
  };

  return (
    <div className="ai-assistant-page">
      {/* ── Hero Welcome Banner ─────────────────────── */}
      <motion.header
        className="welcome-hero-card"
        initial={{ opacity: 0, y: -16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        <div className="hero-content">
          <div className="hero-badge">
            <MdAnalytics /> Farm Telemetry &amp; Operations Intelligence
          </div>
          <h1 className="hero-title">
            <span className="highlight">Grobo</span> Farm Analytics &amp; Reports
          </h1>
          <p className="hero-subtitle">
            Real-time sensor health, threshold compliance, day/night patterns, relay runtime, and exportable PDF farm reports.
          </p>
        </div>

        <div className="hero-logo-box">
          <GroboLogo size={74} />
        </div>
      </motion.header>

      {/* ── Product Selection Section ───────────────── */}
      <section className="ai-products-section">
        <div className="section-title-bar" style={{ flexWrap: "wrap", gap: 12 }}>
          <div className="title-wrap">
            <MdSensors className="section-icon" />
            <h2>Select a Connected Farm Device</h2>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => handleRangeChange(opt.key)}
                style={{
                  padding: "6px 12px",
                  borderRadius: 999,
                  border: "1px solid var(--border-color, #cbd5e1)",
                  background:
                    range === opt.key ? "var(--primary-color, #16a34a)" : "transparent",
                  color: range === opt.key ? "#fff" : "inherit",
                  fontWeight: 600,
                  fontSize: 12.5,
                  cursor: "pointer",
                }}
              >
                {opt.label}
              </button>
            ))}
            <span className="section-count">
              {products.length} device{products.length !== 1 ? "s" : ""}
            </span>
          </div>
        </div>

        <div className="ai-products-grid">
          {products.length > 0 ? (
            products.map((product, i) => {
              if ((!product?.name && !product?.alias) || !product?.uid) {
                return null;
              }

              return (
                <motion.div
                  key={product.uid}
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1 + i * 0.06 }}
                >
                  <ProductCard
                    product={product}
                    isSelected={selectedProduct === product.uid}
                    onGenerate={() => generateReport(product.uid)}
                  />
                </motion.div>
              );
            })
          ) : (
            <div className="no-products-box">
              <p>No registered devices found in your farm account.</p>
            </div>
          )}
        </div>
      </section>

      {/* ── Loading Animation ───────────────────────── */}
      {loadingReport && (
        <motion.div
          className="grobo-analyzing-card"
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4 }}
        >
          <div className="orbital-loader">
            <div className="orbital-ring ring-1" />
            <div className="orbital-ring ring-2" />
            <img src={groboLogo} alt="Grobo Analytics" className="analyzing-logo" />
          </div>

          <div className="analyzing-text">
            <h3>Analyzing Farm Telemetry &amp; Control Logs…</h3>
            <p>
              Computing sensor ranges, day/night patterns, relay runtime, and threshold compliance.
            </p>
          </div>
        </motion.div>
      )}

      {/* ── Error Banner ────────────────────────────── */}
      {error && !loadingReport && (
        <motion.div
          className="ai-error-banner"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <span>{error}</span>
        </motion.div>
      )}

      {/* ── Analytics & Report Results ──────────────── */}
      {activeSnapshot && (
        <div className="ai-results-wrapper" style={{ display: "grid", gap: 20 }}>
          {/* KPI Summary Strip */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
              gap: 12,
            }}
          >
            <div className="report-block" style={{ margin: 0 }}>
              <h4>Farm Health Score</h4>
              <p style={{ fontSize: 22, fontWeight: 700, margin: "6px 0 0" }}>
                {analytics.health?.score ?? "-"} / 100
              </p>
            </div>
            <div className="report-block" style={{ margin: 0 }}>
              <h4>Optimal Range %</h4>
              <p style={{ fontSize: 22, fontWeight: 700, margin: "6px 0 0" }}>
                {analytics.overallInRangePct !== null
                  ? `${analytics.overallInRangePct}%`
                  : "N/A"}
              </p>
            </div>
            <div className="report-block" style={{ margin: 0 }}>
              <h4>Telemetry Uptime</h4>
              <p style={{ fontSize: 22, fontWeight: 700, margin: "6px 0 0" }}>
                {analytics.connectivity?.uptimePct ?? 0}%
              </p>
            </div>
            <div className="report-block" style={{ margin: 0 }}>
              <h4>Control Reliability</h4>
              <p style={{ fontSize: 22, fontWeight: 700, margin: "6px 0 0" }}>
                {analytics.controls?.reliabilityPct ?? 100}%
              </p>
              <span style={{ fontSize: 12, opacity: 0.75 }}>
                {analytics.controls?.totalCommands ?? 0} cmds
                {analytics.controls?.avgResponseMs !== null
                  ? ` · ${analytics.controls.avgResponseMs} ms avg`
                  : ""}
              </span>
            </div>
            <div className="report-block" style={{ margin: 0 }}>
              <h4>Alerts Triggered</h4>
              <p style={{ fontSize: 22, fontWeight: 700, margin: "6px 0 0" }}>
                {analytics.alerts?.total ?? 0}
              </p>
              <span style={{ fontSize: 12, opacity: 0.75 }}>
                {analytics.alerts?.critical ?? 0} critical ·{" "}
                {analytics.alerts?.warning ?? 0} warning
              </span>
            </div>
          </div>

          {/* Per-Sensor Analytics Table */}
          {Array.isArray(analytics.sensors) && analytics.sensors.length > 0 && (
            <div className="report-section" style={{ padding: 20 }}>
              <h3 style={{ marginTop: 0 }}>Sensor Breakdown ({analytics.period?.days}d)</h3>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
                  <thead>
                    <tr style={{ textAlign: "left", borderBottom: "1px solid rgba(148,163,184,0.3)" }}>
                      <th style={{ padding: "8px 6px" }}>Sensor</th>
                      <th style={{ padding: "8px 6px" }}>Latest</th>
                      <th style={{ padding: "8px 6px" }}>Min / Max</th>
                      <th style={{ padding: "8px 6px" }}>Avg</th>
                      <th style={{ padding: "8px 6px" }}>Day / Night</th>
                      <th style={{ padding: "8px 6px" }}>Trend</th>
                      <th style={{ padding: "8px 6px" }}>In-Range</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analytics.sensors.map((s) => (
                      <tr
                        key={s.key}
                        style={{ borderBottom: "1px solid rgba(148,163,184,0.15)" }}
                      >
                        <td style={{ padding: "8px 6px", fontWeight: 600 }}>
                          {s.label} {s.unit ? `(${s.unit})` : ""}
                        </td>
                        <td style={{ padding: "8px 6px" }}>{s.latest ?? "-"}</td>
                        <td style={{ padding: "8px 6px" }}>
                          {s.min} / {s.max}
                        </td>
                        <td style={{ padding: "8px 6px" }}>{s.avg}</td>
                        <td style={{ padding: "8px 6px" }}>
                          {s.dayAvg ?? "-"} / {s.nightAvg ?? "-"}
                        </td>
                        <td style={{ padding: "8px 6px", textTransform: "capitalize" }}>
                          {s.trendDirection}
                          {s.trendDelta !== null
                            ? ` (${s.trendDelta > 0 ? "+" : ""}${s.trendDelta})`
                            : ""}
                        </td>
                        <td style={{ padding: "8px 6px" }}>
                          {s.inRangePct !== null ? `${s.inRangePct}%` : "No threshold"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Relay / Pump Runtime Table */}
          {Array.isArray(analytics.controls?.controls) &&
            analytics.controls.controls.length > 0 && (
              <div className="report-section" style={{ padding: 20 }}>
                <h3 style={{ marginTop: 0 }}>
                  Relay &amp; Pump Activity ({analytics.period?.days}d)
                </h3>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
                    <thead>
                      <tr style={{ textAlign: "left", borderBottom: "1px solid rgba(148,163,184,0.3)" }}>
                        <th style={{ padding: "8px 6px" }}>Control</th>
                        <th style={{ padding: "8px 6px" }}>ON Cycles</th>
                        <th style={{ padding: "8px 6px" }}>OFF Cycles</th>
                        <th style={{ padding: "8px 6px" }}>Est. Runtime</th>
                        <th style={{ padding: "8px 6px" }}>Timeouts</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.controls.controls.map((c) => (
                        <tr
                          key={c.pin}
                          style={{ borderBottom: "1px solid rgba(148,163,184,0.15)" }}
                        >
                          <td style={{ padding: "8px 6px", fontWeight: 600 }}>
                            {c.name} ({c.pin})
                          </td>
                          <td style={{ padding: "8px 6px" }}>{c.onCount}</td>
                          <td style={{ padding: "8px 6px" }}>{c.offCount}</td>
                          <td style={{ padding: "8px 6px" }}>{c.estimatedRuntimeHours} hrs</td>
                          <td style={{ padding: "8px 6px" }}>{c.timeoutCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

          <ReportDisplay key={activeSnapshot.id} snapshot={activeSnapshot} />
        </div>
      )}
    </div>
  );
};

export default AiAssistantPage;
