import { useEffect, useState, useContext, useCallback, useRef } from "react";
import PropTypes from "prop-types";
import {
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Typography,
  Switch,
  Slider,
  Button,
  Tooltip,
  TextField,
  Divider,
  CircularProgress
} from "@mui/material";
import SettingsRemoteIcon from "@mui/icons-material/SettingsRemote";
import PrecisionManufacturingIcon from "@mui/icons-material/PrecisionManufacturing";
import ElectricBoltIcon from "@mui/icons-material/ElectricBolt";
import { motion } from "framer-motion";
import { ProductContext } from "../../../context/ProductContext";
import fetchUser from "../../../api/fetchuser";
import Swal from "sweetalert2";
import { useMqttControl } from "../../../hooks/useMqttControl";
import ControlTimers from "../../controlTimers/ControlTimers";
import FarmWeatherCard from "../../farmWeather/FarmWeatherCard";
import { handleBoundaryWheel } from "../../../utils/scrollHelper";
import "./AreaCards.scss";

const controlKey = (control) => String(control._id ?? control.pin);

const AreaCards = ({ expanded, setExpanded }) => {
  const {
    products,
    selectedProductUid,
    setSelectedProductUid,
    selectedProduct,
    setSelectedProductDetails,
    refetchProducts,
  } = useContext(ProductContext);
  const productDetails = selectedProduct;
  const [thresholds, setThresholds] = useState({});
  const [offsets, setOffsets] = useState({});
  const [controlStates, setControlStates] = useState({});
  const [pendingControls, setPendingControls] = useState({});
  const controlVersionsRef = useRef({});
  const [modeSwitchLoading, setModeSwitchLoading] = useState(false);

  // Tracks the last-saved threshold + offset per controlId so we can detect dirty state
  const originalConfigRef = useRef({});

  // Returns true if the user has changed threshold or offset for this control
  const isDirty = (controlId) => {
    const orig = originalConfigRef.current[controlId];
    if (!orig) return false;
    return (
      Number(thresholds[controlId]) !== Number(orig.threshold) ||
      Number(offsets[controlId]) !== Number(orig.offset)
    );
  };

  // State Versioning & External Feedback (§2 & §4)
  const handleExternalFeedback = useCallback((feedback) => {
    if (!feedback || !feedback.pin) return;
    const pinStr = String(feedback.pin).trim().toUpperCase();

    const ctrl = selectedProduct?.controls?.find(
      (c) => String(c.pin).trim().toUpperCase() === pinStr
    );
    if (!ctrl) return;

    const controlId = controlKey(ctrl);
    const localVer = controlVersionsRef.current[controlId] ?? 0;
    const incomingVer =
      typeof feedback.stateVersion === "number"
        ? feedback.stateVersion
        : localVer;

    // Architecture Rule 4: Only apply incoming state updates if incoming.stateVersion >= local.stateVersion
    if (incomingVer >= localVer) {
      if (typeof feedback.stateVersion === "number") {
        controlVersionsRef.current[controlId] = incomingVer;
      }
      if (feedback.state) {
        const normalizedState = String(feedback.state).toUpperCase();
        setControlStates((prev) => ({ ...prev, [controlId]: normalizedState }));
      }
      setPendingControls((prev) => {
        if (prev[controlId]) {
          const updated = { ...prev };
          delete updated[controlId];
          return updated;
        }
        return prev;
      });
    } else {
      console.warn(
        `[Sync] Discarded stale feedback for pin ${pinStr}: incoming v${incomingVer} < local v${localVer}`
      );
    }
  }, [selectedProduct]);

  const { publishCommandWithFeedback } = useMqttControl(selectedProductUid, handleExternalFeedback);

  const collapseTimerRef = useRef(null);

  const startCollapseTimer = useCallback(() => {
    if (collapseTimerRef.current) clearTimeout(collapseTimerRef.current);
    collapseTimerRef.current = setTimeout(() => {
      setExpanded(false);
    }, 10000); // Collapse automatically after 10 seconds of no interaction
  }, [setExpanded]);

  const clearCollapseTimer = useCallback(() => {
    if (collapseTimerRef.current) {
      clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (expanded) {
      startCollapseTimer();
    } else {
      clearCollapseTimer();
    }
    return () => clearCollapseTimer();
  }, [expanded, startCollapseTimer, clearCollapseTimer]);

  const parseApiResponse = async (response) => {
    const rawBody = await response.text();
    const contentType = response.headers.get("content-type") || "";
    if (!rawBody) return null;
    if (contentType.includes("application/json")) {
      try {
        return JSON.parse(rawBody);
      } catch {
        return rawBody;
      }
    }
    try {
      return JSON.parse(rawBody);
    } catch {
      return rawBody;
    }
  };

  // Populate control states when the selected product changes (§4: State Versioning)
  useEffect(() => {
    if (selectedProduct && selectedProduct.controls) {
      setSelectedProductDetails?.(selectedProduct);
      const initThresh = {};
      const initOffsets = {};
      const initOriginals = {};
      selectedProduct.controls.forEach((c) => {
        const thresh = c.threshHold !== undefined && c.threshHold !== null ? Number(c.threshHold) : 0;
        const off = c.offset !== undefined && c.offset !== null ? Number(c.offset) : (c.min ?? 0);
        initThresh[controlKey(c)] = isNaN(thresh) ? 0 : thresh;
        initOffsets[controlKey(c)] = isNaN(off) ? (c.min ?? 0) : off;
        initOriginals[controlKey(c)] = { threshold: initThresh[controlKey(c)], offset: initOffsets[controlKey(c)] };
      });
      setThresholds(initThresh);
      setOffsets(initOffsets);
      setControlStates((prev) => {
        const next = { ...prev };
        selectedProduct.controls.forEach((c) => {
          const currentVer = controlVersionsRef.current[controlKey(c)] ?? -1;
          const incomingVer = typeof c.stateVersion === "number" ? c.stateVersion : 0;
          if (incomingVer >= currentVer) {
            controlVersionsRef.current[controlKey(c)] = incomingVer;
            next[controlKey(c)] = (c.state || "OFF").toUpperCase();
          }
        });
        return next;
      });
      originalConfigRef.current = initOriginals;
    }
  }, [selectedProduct, setSelectedProductDetails]);

  const handlePowerStateChange = useCallback((pin, newState) => {
    const ctrl = selectedProduct?.controls?.find(
      (c) => String(c.pin).trim().toUpperCase() === String(pin).trim().toUpperCase()
    );
    if (ctrl) {
      setControlStates((prev) => ({ ...prev, [controlKey(ctrl)]: newState.toUpperCase() }));
    }
  }, [selectedProduct]);

  useEffect(() => {
    fetchUser().catch(console.error);
  }, []);

  // Sync mode changes internally
  useEffect(() => {
    const handleRefresh = () => refetchProducts();
    window.addEventListener("thresholds-updated", handleRefresh);
    return () => window.removeEventListener("thresholds-updated", handleRefresh);
  }, [refetchProducts]);

  const handleThresholdChange = (controlId, value) => {
    const formatted = typeof value === "number" ? Math.round(value * 100) / 100 : value;
    setThresholds((prev) => ({ ...prev, [controlId]: formatted }));
  };

  const handleOffsetChange = (controlId, value) => {
    const formatted = typeof value === "number" ? Math.round(value * 100) / 100 : value;
    setOffsets((prev) => ({ ...prev, [controlId]: formatted }));
  };

  const handleSaveThreshold = (control) => {
    const { pin } = control;
    const controlId = controlKey(control);
    const threshold = Number(thresholds[controlId]) || 0;
    const offset = Number(offsets[controlId]) || 0;
    const payload = { command: "SetThreshold", pin, threshold, offset };

    Swal.fire({ title: "Sending...", text: "Waiting for Device feedback", allowOutsideClick: false, didOpen: () => Swal.showLoading() });

    publishCommandWithFeedback(
      payload,
      async () => {
        Swal.close();

        try {
          const response = await fetch(`${import.meta.env.VITE_REACT_APP_API_URL}/api/v1/command/control/save`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              uid: String(selectedProductUid),
              pin,
              controlId: control.controlId || undefined,
              controlSubdocumentId: control._id || undefined,
              value: String(threshold),
              offset,
              mode: "threshold",
            }),
          });
          if (!response.ok) {
            const result = await parseApiResponse(response);
            throw new Error(result?.error?.message || result?.message || "Could not save configuration.");
          }
          await refetchProducts();
          originalConfigRef.current[controlId] = { threshold, offset };
          window.dispatchEvent(new CustomEvent("thresholds-updated", { detail: { uid: selectedProductUid } }));
          Swal.fire("Success", "Configuration saved successfully", "success");
        } catch (error) {
          await refetchProducts().catch(console.warn);
          Swal.fire("Save failed", error.message, "error");
        }
      },
      () => {
        Swal.close();
        Swal.fire("❌ Timeout", "Device did not respond", "error");
      }
    );
  };

  const handleTogglePower = (control, currentState) => {
    const { pin } = control;
    const controlId = controlKey(control);
    if (pendingControls[controlId]) return;

    const newState = currentState === "ON" ? "OFF" : "ON";
    const payload = { command: "SetPower", pin, state: newState };

    // Part 2: Never Confirm Power State Immediately (Pending State)
    setPendingControls((prev) => ({ ...prev, [controlId]: true }));

    publishCommandWithFeedback(
      payload,
      async (feedback) => {
        // Part 2: Device Feedback as Single Source of Truth
        setPendingControls((prev) => {
          const next = { ...prev };
          delete next[controlId];
          return next;
        });

        const localVer = controlVersionsRef.current[controlId] ?? 0;
        const incomingVer =
          typeof feedback?.stateVersion === "number"
            ? feedback.stateVersion
            : localVer + 1;

        if (incomingVer >= localVer) {
          controlVersionsRef.current[controlId] = incomingVer;
          const confirmedState = feedback?.state ? String(feedback.state).toUpperCase() : newState;
          setControlStates((prev) => ({ ...prev, [controlId]: confirmedState }));
        }

        try {
          const feedbackPayload = {
            uid: String(selectedProductUid),
            pin: String(pin),
            controlId: control.controlId || undefined,
            controlSubdocumentId: control._id || undefined,
            value: String(newState),
            mode: "state",
          };

          const res = await fetch(`${import.meta.env.VITE_REACT_APP_API_URL}/api/v1/command/control/save`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(feedbackPayload),
          });
          await parseApiResponse(res);
          await refetchProducts();
        } catch (err) {
          console.warn("Error saving control state to backend:", err);
        }

        window.dispatchEvent(
          new CustomEvent("thresholds-updated", { detail: { uid: selectedProductUid } })
        );

        const Toast = Swal.mixin({
          toast: true,
          position: "top-end",
          showConfirmButton: false,
          timer: 3000,
          timerProgressBar: true,
        });
        Toast.fire({
          icon: "success",
          title: `Control turned ${newState}`,
        });
      },
      () => {
        // Part 2: If device feedback does not arrive within 25 seconds,
        // revert the switch back to its original state and show: "Device unreachable. State unchanged."
        setPendingControls((prev) => {
          const next = { ...prev };
          delete next[controlId];
          return next;
        });

        setControlStates((prev) => ({ ...prev, [controlId]: currentState }));

        Swal.fire({
          icon: "error",
          title: "Timeout",
          text: "Device unreachable. State unchanged.",
        });
      }
    );
  };

  const updateGlobalModeInBackend = async (newMode) => {
    const baseUrl = import.meta.env.VITE_REACT_APP_API_URL;
    const endpointCandidates = [
      { url: `${baseUrl}/api/v1/user/product/mode/${selectedProductUid}`, method: "POST" },
      { url: `${baseUrl}/api/v1/user/product/mode/${selectedProductUid}`, method: "PUT" },
      { url: `${baseUrl}/api/v1/product/${selectedProductUid}/mode`, method: "POST" },
      { url: `${baseUrl}/api/v1/product/${selectedProductUid}/mode`, method: "PUT" },
    ];

    let lastError = null;
    for (const candidate of endpointCandidates) {
      try {
        const response = await fetch(candidate.url, {
          method: candidate.method,
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: newMode }),
        });
        const result = await parseApiResponse(response);
        if (response.ok) return result;
        const message = result?.message || result || `HTTP ${response.status}`;
        lastError = new Error(`${candidate.method} ${candidate.url} failed: ${message}`);
        if (response.status !== 404) throw lastError;
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new Error("Failed to update backend global mode");
  };

  const handleModeToggle = async () => {
    if (!selectedProductUid || modeSwitchLoading || !productDetails?.controls?.length) return;

    const newMode = productDetails.mode === "manual" ? "automate" : "manual";
    setModeSwitchLoading(true);

    Swal.fire({
      title: "Switching mode...",
      text: "Updating product configuration...",
      allowOutsideClick: false,
      didOpen: () => Swal.showLoading()
    });

    try {
      await Promise.all(
        productDetails.controls.map(
          (control) =>
            new Promise((resolve, reject) => {
              const threshold = control.threshHold ?? 1;
              const offset = control.offset ?? control.min ?? 1;
              const supportsAuto = control.supportsAuto !== false;
              const shouldSendAuto = newMode === "automate" && supportsAuto;

              const modePayload =
                shouldSendAuto
                  ? {
                    command: "SetMode",
                    pin: control.pin,
                    mode: "Auto",
                    threshold,
                    offset: Math.max(0, offset),
                  }
                  : {
                    command: "SetMode",
                    pin: control.pin,
                    mode: "Manual",
                  };

              publishCommandWithFeedback(
                modePayload,
                () => resolve(),
                () => reject(new Error(`Device did not confirm mode command for ${control.name || control.pin}`))
              );
            })
        )
      );

      const result = await updateGlobalModeInBackend(newMode);
      await refetchProducts();

      const messageLines = [
        `Switched to ${newMode.toUpperCase()} mode`,
        `\n✅ Updated: ${result?.updatedControls?.length || 0} controls`,
        result?.skippedControls?.length > 0 ? `Manual-only: ${result.skippedControls.length} controls` : ""
      ].filter(Boolean);

      Swal.fire("✅ Mode Updated", messageLines.join(""), "success");
    } catch (error) {
      Swal.fire("❌ Failed", error.message || "Could not switch mode. Please try again.", "error");
      await refetchProducts();
    } finally {
      setModeSwitchLoading(false);
    }
  };

  const controls = productDetails?.controls || [];

  return (
    <section className="content-area-cards">
      {/* ── Product Dropdown Selector & Compact Weather Row ─────────── */}
      <div className="product-weather-row">
        <div className="dropdown-container">
          <FormControl fullWidth variant="outlined" className="product-select-form">
            <InputLabel shrink>Select Product</InputLabel>
            <Select
              label="Select Product"
              value={selectedProductUid || ""}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedProductUid(val);
                localStorage.setItem("selectedProductUid", val);
              }}
              displayEmpty
            >
              {products.map((p) => (
                <MenuItem key={p._id || p.uid} value={p.uid}>
                  {p.alias || p.customName || p.name || p.uid}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </div>
        <div className="weather-inline-container">
          <FarmWeatherCard compact={true} />
        </div>
      </div>

      {/* ── Top Stat Cards Row ─────────────────────────────────────── */}
      <div className="area-cards-row">
        <motion.div className="area-card" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <PrecisionManufacturingIcon className="card-icon" />
          <div className="info-content">
            <p className="info-title">Product</p>
            <p className="info-value">{productDetails?.alias || "—"}</p>
          </div>
        </motion.div>

        <motion.div className="area-card" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <ElectricBoltIcon className="card-icon" />
          <div className="info-content">
            <p className="info-title">Mode</p>
            <div className="mode-toggle">
              <Tooltip title={!controls.length ? "Mode toggle disabled — no controls" : ""} arrow>
                <span>
                  <Switch
                    checked={productDetails?.mode === "automate"}
                    onChange={handleModeToggle}
                    disabled={!controls.length || modeSwitchLoading}
                  />
                </span>
              </Tooltip>
              <span>{productDetails?.mode?.toUpperCase() || "MANUAL"}</span>
            </div>
          </div>
        </motion.div>

        <motion.div className="area-card" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <SettingsRemoteIcon className="card-icon" />
          <div className="info-content">
            <p className="info-title">Controls</p>
            <p className="info-value">{controls.length}</p>
          </div>
        </motion.div>
      </div>

      {/* ── Collapsible Controller Configuration Drawer ───────────── */}
      <div
        className={`control-panel-flat ${!expanded ? "collapsed" : ""}`}
        onMouseEnter={clearCollapseTimer}
        onMouseMove={clearCollapseTimer}
        onMouseLeave={() => {
          if (expanded) startCollapseTimer();
        }}
      >
        <div
          className="control-panel-header"
          onClick={() => setExpanded(!expanded)}
          style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center" }}
        >
          <Typography variant="h6" className="panel-title">
            ⚙️ Controller Configuration
          </Typography>
          <span
            className="toggle-icon-btn"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: "28px",
              height: "28px",
              borderRadius: "50%",
              background: "rgba(255, 255, 255, 0.04)",
              border: "1px solid var(--card-border)",
              cursor: "pointer"
            }}
          >
            <span style={{
              display: "block",
              transform: expanded ? "rotate(0deg)" : "rotate(-90deg)",
              transition: "transform 0.3s cubic-bezier(0.16, 1, 0.3, 1)",
              fontSize: "0.85rem",
              color: "var(--primary-emerald)",
              lineHeight: 1
            }}>
              ▼
            </span>
          </span>
        </div>

        {expanded && (
          <div className="control-panel-body" onWheel={handleBoundaryWheel}>
            {controls.length === 0 ? (
              <div className="no-controls-msg">
                ⚠️ No controls available for this product.
              </div>
            ) : (
              <div className="controls-grid">
                {controls.map((control) => (
                  <div className="control-card" key={controlKey(control)}>
                    <div className="control-header-box">
                      <span className="control-title">
                        {control.name}
                      </span>
                    </div>

                    {/* Power Button - In Manual Mode OR for Manual-Only Controls */}
                    {(productDetails?.mode === "manual" || (productDetails?.mode === "automate" && !control.supportsAuto)) && (
                      <div className={`control-power-box ${pendingControls[controlKey(control)] ? "pending" : ""} ${controlStates[controlKey(control)] === "ON" ? 'state-on' : 'state-off'}`}>
                        <div className="state-info">
                          <span className="state-label">Status</span>
                          <span className="state-text">
                            {pendingControls[controlKey(control)]
                              ? "SYNCING..."
                              : (controlStates[controlKey(control)] || 'N/A')}
                          </span>
                        </div>
                        <Tooltip title={pendingControls[controlKey(control)] ? "Waiting for device confirmation..." : !controlStates[controlKey(control)] ? "No state data" : ""}>
                          <span>
                            <Button
                              onClick={() =>
                                handleTogglePower(control, controlStates[controlKey(control)])
                              }
                              disabled={!controlStates[controlKey(control)] || pendingControls[controlKey(control)]}
                              sx={{
                                minWidth: 110,
                                fontWeight: 800,
                                borderRadius: "10px",
                                fontFamily: "var(--font-family-jakarta)",
                                textTransform: "none",
                                fontSize: "0.82rem",
                                py: 0.7,
                                ...(pendingControls[controlKey(control)] ? {
                                  border: "1px solid rgba(245, 158, 11, 0.4) !important",
                                  color: "#f59e0b !important",
                                  background: "rgba(245, 158, 11, 0.1) !important",
                                } : controlStates[controlKey(control)] === "ON" ? {
                                  background: "var(--color-success) !important",
                                  backgroundColor: "var(--color-success) !important",
                                  color: "#050a15 !important",
                                  boxShadow: "0 4px 12px rgba(16, 185, 129, 0.25) !important"
                                } : {
                                  border: "1px solid var(--card-border) !important",
                                  color: "var(--text-secondary) !important",
                                  background: "rgba(255, 255, 255, 0.02) !important",
                                  backgroundColor: "rgba(255, 255, 255, 0.02) !important",
                                  "&:hover": {
                                    borderColor: "var(--primary-emerald) !important",
                                    color: "var(--primary-emerald) !important",
                                    background: "rgba(0, 242, 155, 0.08) !important"
                                  }
                                })
                              }}
                            >
                              {pendingControls[controlKey(control)] ? (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                  <CircularProgress size={14} color="inherit" />
                                  <span>Syncing...</span>
                                </span>
                              ) : controlStates[controlKey(control)] === "ON" ? (
                                "⚡ Turn OFF"
                              ) : (
                                "🔌 Turn ON"
                              )}
                            </Button>
                          </span>
                        </Tooltip>
                      </div>
                    )}

                    {/* V2 Timer & Schedule — manual control context */}
                    {(productDetails?.mode === "manual" || (productDetails?.mode === "automate" && !control.supportsAuto)) && (
                      <ControlTimers
                        productId={productDetails?._id || productDetails?.id}
                        productUid={selectedProductUid}
                        control={control}
                        onChanged={refetchProducts}
                        capabilities={productDetails?.capabilities}
                        onPowerStateChange={handlePowerStateChange}
                        publishCommandWithFeedback={publishCommandWithFeedback}
                      />
                    )}

                    {/* Manual-Only Indicator */}
                    {productDetails?.mode === "manual" && !control.supportsAuto && (
                      <div className="manual-only-indicator">
                        🪜 Manual Control Only
                      </div>
                    )}

                    {/* Threshold Controls - Only in Automate Mode for Controls that Support Automation */}
                    {productDetails?.mode === "automate" && control.supportsAuto && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                        {/* Threshold Section */}
                        <div className="threshold-slider-group">
                          <div className="slider-header">
                            <span className="slider-label">Threshold</span>
                            <span className="slider-range-text">Range: {control.min} - {control.max}</span>
                          </div>
                          <div className="slider-row">
                            <Slider
                              value={
                                thresholds[controlKey(control)] !== undefined && thresholds[controlKey(control)] !== ""
                                  ? Number(thresholds[controlKey(control)]) || 0
                                  : Number(control.min ?? 0)
                              }
                              min={Number(control.min ?? 0)}
                              max={Number(control.max ?? 100)}
                              step={0.1}
                              valueLabelDisplay="auto"
                              onChange={(_, val) => handleThresholdChange(controlKey(control), val)}
                            />
                            <TextField
                              type="number"
                              value={thresholds[controlKey(control)] ?? 0}
                              onChange={(e) => {
                                const rawValue = e.target.value;
                                if (rawValue === '') {
                                  handleThresholdChange(controlKey(control), '');
                                } else {
                                  const parsed = parseFloat(rawValue);
                                  if (!isNaN(parsed)) {
                                    handleThresholdChange(controlKey(control), rawValue);
                                  }
                                }
                              }}
                              onBlur={(e) => {
                                const rawValue = String(e.target.value).trim();
                                if (rawValue === '' || isNaN(Number(rawValue))) {
                                  handleThresholdChange(controlKey(control), Number(control.min ?? 0));
                                } else {
                                  const parsed = parseFloat(rawValue);
                                  handleThresholdChange(controlKey(control), parsed);
                                }
                              }}
                              size="small"
                              inputProps={{ min: control.min, max: control.max, step: 0.1 }}
                            />
                          </div>
                        </div>

                        {/* Offset Section */}
                        <div className="threshold-slider-group">
                          <div className="slider-header">
                            <span className="slider-label">Offset</span>
                            <span className="slider-range-text">Range: {control.min} - {control.max}</span>
                          </div>
                          <div className="slider-row">
                            <Slider
                              value={
                                offsets[controlKey(control)] !== undefined && offsets[controlKey(control)] !== ""
                                  ? Number(offsets[controlKey(control)]) || 0
                                  : Number(control.min ?? 0)
                              }
                              min={Number(control.min ?? 0)}
                              max={Number(control.max ?? 100)}
                              step={0.1}
                              valueLabelDisplay="auto"
                              onChange={(_, val) => handleOffsetChange(controlKey(control), val)}
                            />
                            <TextField
                              type="number"
                              value={offsets[controlKey(control)] ?? (control.min ?? 0)}
                              onChange={(e) => {
                                const rawValue = e.target.value;
                                if (rawValue === '') {
                                  handleOffsetChange(controlKey(control), '');
                                } else {
                                  const parsed = parseFloat(rawValue);
                                  if (!isNaN(parsed)) {
                                    handleOffsetChange(controlKey(control), rawValue);
                                  }
                                }
                              }}
                              onBlur={(e) => {
                                const rawValue = String(e.target.value).trim();
                                if (rawValue === '' || isNaN(Number(rawValue))) {
                                  handleOffsetChange(controlKey(control), Number(control.min ?? 0));
                                } else {
                                  const parsed = parseFloat(rawValue);
                                  handleOffsetChange(controlKey(control), parsed);
                                }
                              }}
                              size="small"
                              inputProps={{ min: control.min, max: control.max, step: 0.1 }}
                            />
                          </div>
                        </div>

                        <Divider />

                        <Button
                          variant="contained"
                          color="primary"
                          fullWidth
                          size="large"
                          disabled={!isDirty(controlKey(control))}
                          onClick={() => handleSaveThreshold(control)}
                          sx={{
                            py: 1.2,
                            fontWeight: 800,
                            borderRadius: "12px",
                            fontFamily: "var(--font-family-jakarta)",
                            textTransform: "none",
                            transition: "all 0.25s ease",
                            background: isDirty(controlKey(control))
                              ? "linear-gradient(135deg, var(--primary-emerald) 0%, #00b880 100%) !important"
                              : "rgba(255,255,255,0.04) !important",
                            color: isDirty(controlKey(control))
                              ? "#060b13 !important"
                              : "var(--text-muted) !important",
                            boxShadow: isDirty(controlKey(control))
                              ? "0 4px 12px rgba(0, 242, 155, 0.15) !important"
                              : "none !important",
                            border: isDirty(controlKey(control))
                              ? "none"
                              : "1px solid var(--card-border) !important",
                            "&:hover": isDirty(controlKey(control)) ? {
                              background: "linear-gradient(135deg, var(--secondary-teal) 0%, var(--primary-emerald) 100%) !important",
                              boxShadow: "0 6px 16px rgba(0, 242, 155, 0.25) !important"
                            } : {},
                            "body.light-mode &": {
                              color: isDirty(controlKey(control)) ? "white !important" : "var(--text-muted) !important"
                            }
                          }}
                        >
                          {isDirty(controlKey(control)) ? "Save Configuration" : "No Changes"}
                        </Button>
                      </div>
                    )}

                    {/* Manual-Only Notice in Automate Mode */}
                    {productDetails?.mode === "automate" && !control.supportsAuto && (
                      <Typography variant="caption" sx={{ color: 'var(--color-error)', fontWeight: 800, fontFamily: "var(--font-family-jakarta)" }}>
                        ⚠️ Manual controls only (automatic mode not supported).
                      </Typography>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};

AreaCards.propTypes = {
  expanded: PropTypes.bool.isRequired,
  setExpanded: PropTypes.func.isRequired,
};

export default AreaCards;
