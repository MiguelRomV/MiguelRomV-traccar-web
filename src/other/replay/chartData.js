// Statistics always use every valid telemetry sample, before drawing reduction.
export const chartValue = (point, variable) => {
  const value =
    variable === "altitude"
      ? point.altitude
      : variable === "speed"
        ? point.speed
        : point.attributes?.ignition;
  if (variable === "altitude" && value === 0) return null;
  if (variable === "ignition")
    return typeof value === "boolean" ? Number(value) : null;
  return typeof value === "number" && Number.isFinite(value)
    ? value * (variable === "speed" ? 1.852 : 1)
    : null;
};
export function buildChartData(positions, variable) {
  const all = positions.map((point) => ({
    time: Date.parse(point.fixTime),
    value: chartValue(point, variable),
  }));
  let minimum = null,
    maximum = null,
    total = 0,
    count = 0,
    ascent = 0,
    descent = 0,
    onSeconds = 0,
    offSeconds = 0;
  all.forEach((point, i) => {
    if (point.value !== null) {
      if (!minimum || point.value < minimum.value) minimum = point;
      if (!maximum || point.value > maximum.value) maximum = point;
      total += point.value;
      count += 1;
    }
    const previous = all[i - 1];
    if (!previous) return;
    if (
      variable === "altitude" &&
      previous.value !== null &&
      point.value !== null
    ) {
      const change = point.value - previous.value;
      ascent += Math.max(0, change);
      descent += Math.max(0, -change);
    }
    if (variable === "ignition" && previous.value !== null) {
      const seconds = Math.max(0, (point.time - previous.time) / 1000);
      if (previous.value) onSeconds += seconds;
      else offSeconds += seconds;
    }
  });
  // Keep each bucket's extrema and gap edges so peaks and missing readings survive.
  const step = Math.max(1, Math.ceil(all.length / 500));
  const indices = new Set([0, all.length - 1]);
  for (let start = 0; start < all.length; start += step) {
    let low = start,
      high = start;
    for (let i = start; i < Math.min(start + step, all.length); i += 1) {
      if (variable === "ignition" && all[i].value !== all[i - 1]?.value) {
        indices.add(i);
        if (i) indices.add(i - 1);
      }
      if (all[i].value !== null) {
        if (all[low].value === null || all[i].value < all[low].value) low = i;
        if (all[high].value === null || all[i].value > all[high].value)
          high = i;
      }
      if ((all[i].value === null) !== (all[i - 1]?.value === null)) {
        indices.add(i);
        if (i) indices.add(i - 1);
      }
    }
    indices.add(start);
    indices.add(low);
    indices.add(high);
  }
  return {
    data: [...indices]
      .filter((i) => i >= 0 && i < all.length)
      .sort((a, b) => a - b)
      .map((i) => all[i]),
    minimum,
    maximum,
    validCount: count,
    average: count ? total / count : null,
    ascent,
    descent,
    onSeconds,
    offSeconds,
  };
}
