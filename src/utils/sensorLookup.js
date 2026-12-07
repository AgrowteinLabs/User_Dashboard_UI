/**
 * Resolves sensor telemetry or history series from a data map by exact key,
 * space/underscore normalization, case-insensitive match, or base-name alias
 * (e.g., "Temperature_2" -> "Temperature", "CO2 Sensor 2" -> "CO2").
 */
export const resolveSensorEntry = (source, sensorKey) => {
  if (!source || typeof source !== "object" || !sensorKey) return undefined;

  const isNonEmpty = (val) =>
    Array.isArray(val) ? val.length > 0 : val !== undefined && val !== null;

  // 1. Exact & space/underscore variants
  const directCandidates = [
    sensorKey,
    sensorKey.replace(/ /g, "_"),
    sensorKey.replace(/_/g, " "),
  ];
  for (const key of directCandidates) {
    if (isNonEmpty(source[key])) return source[key];
  }

  const keys = Object.keys(source);
  const lowerTarget = sensorKey.toLowerCase();

  // 2. Case-insensitive exact match
  const ciMatch = keys.find(
    (k) =>
      k.toLowerCase() === lowerTarget ||
      k.toLowerCase() === lowerTarget.replace(/ /g, "_") ||
      k.toLowerCase() === lowerTarget.replace(/_/g, " ")
  );
  if (ciMatch && isNonEmpty(source[ciMatch])) {
    return source[ciMatch];
  }

  // 3. Base-name / alias fallback (only strip trailing _N or " N", never "co2" -> "co")
  const baseName = lowerTarget
    .replace(/\s*sensor(?:\s*\d+)?$/i, "")
    .replace(/[_\s]+\d+$/, "")
    .trim();

  const aliasMap = {
    "electric conductivity": ["tds", "ec"],
    tds: ["electric conductivity", "ec"],
    co2: ["co2 sensor", "co2_sensor", "co2 sensor 1", "co2 sensor 2"],
  };

  const fallbackCandidates = [baseName, ...(aliasMap[baseName] || [])].filter(Boolean);
  for (const candidate of fallbackCandidates) {
    const foundKey = keys.find((k) => k.toLowerCase() === candidate);
    if (foundKey && isNonEmpty(source[foundKey])) {
      return source[foundKey];
    }
  }

  return undefined;
};
