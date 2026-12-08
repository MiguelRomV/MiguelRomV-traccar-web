export const eventTime = (event) =>
  Date.parse(event.eventTime || event.serverTime || event.fixTime);
export const distanceKm = (a, b) => {
  const rad = Math.PI / 180,
    dLat = (b.latitude - a.latitude) * rad,
    dLon = (b.longitude - a.longitude) * rad;
  const v =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * rad) *
      Math.cos(b.latitude * rad) *
      Math.sin(dLon / 2) ** 2;
  return (
    6371 *
    2 *
    Math.atan2(Math.sqrt(Math.min(1, v)), Math.sqrt(Math.max(0, 1 - v)))
  );
};
export const nearestIndex = (positions, time) => {
  if (!positions.length || !Number.isFinite(time)) return 0;
  let low = 0,
    high = positions.length - 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (Date.parse(positions[mid].fixTime) < time) low = mid + 1;
    else high = mid;
  }
  return low > 0 &&
    Math.abs(Date.parse(positions[low - 1].fixTime) - time) <
      Math.abs(Date.parse(positions[low].fixTime) - time)
    ? low - 1
    : low;
};
export const durationLabel = (seconds = 0) => {
  const n = Math.max(0, Math.round(seconds));
  return n >= 3600
    ? `${Math.floor(n / 3600)} h ${Math.floor((n % 3600) / 60)} min`
    : `${Math.floor(n / 60)} min ${n % 60} s`;
};
export const eventKind = (event) =>
  ["ignitionOn", "ignitionOff"].includes(event.type)
    ? "ignition"
    : event.type === "deviceMoving"
      ? "moving"
      : event.type === "deviceStopped"
        ? "stopped"
        : [
              "alarm",
              "deviceOverspeed",
              "deviceFuelDrop",
              "deviceFuelIncrease",
              "geofenceEnter",
              "geofenceExit",
              "maintenance",
              "driverChanged",
            ].includes(event.type)
          ? "alert"
          : null;
export const eventColors = {
  moving: "#22C55E",
  stopped: "#E53935",
  alert: "#F59E0B",
  ignition: "#1E88FF",
};
export const eventLabel = (event) =>
  ({
    ignitionOn: "Ignición encendida",
    ignitionOff: "Ignición apagada",
    deviceMoving: "En ruta",
    deviceStopped: "Detenido",
    alarm: "Alerta",
    deviceOverspeed: "Exceso de velocidad",
    deviceFuelDrop: "Descenso de combustible",
    deviceFuelIncrease: "Carga de combustible",
    geofenceEnter: "Entrada a geocerca",
    geofenceExit: "Salida de geocerca",
    maintenance: "Mantenimiento",
    driverChanged: "Cambio de conductor",
  })[event.type] || event.type;
export function buildReplayData(positions, events) {
  if (!positions.length) return { metrics: [], timeline: [] };
  const metrics = [];
  let distance = 0,
    maximum = 0,
    movingSeconds = 0,
    stops = 0,
    start = 0;
  const timeline = [];
  const span = (end, boundary = end) =>
    timeline.push({
      id: `span-${start}`,
      kind: positions[start].speed > 0 ? "moving" : "stopped",
      label: positions[start].speed > 0 ? "En ruta" : "Detenido",
      start,
      end,
      boundary,
    });
  positions.forEach((point, i) => {
    const previous = positions[i - 1],
      moving = point.speed > 0;
    if (!moving && (!previous || previous.speed > 0)) stops += 1;
    if (previous) {
      distance += distanceKm(previous, point);
      if (previous.speed > 0)
        movingSeconds += Math.max(
          0,
          (Date.parse(point.fixTime) - Date.parse(previous.fixTime)) / 1000,
        );
      if (moving !== previous.speed > 0) {
        span(i - 1, i);
        start = i;
      }
      if (
        point.attributes?.ignition !== undefined &&
        previous.attributes?.ignition !== undefined &&
        point.attributes.ignition !== previous.attributes.ignition
      )
        timeline.push({
          id: `ignition-${i}`,
          kind: "ignition",
          label: point.attributes.ignition
            ? "Ignición encendida"
            : "Ignición apagada",
          start: i,
          end: i,
        });
    }
    maximum = Math.max(maximum, (point.speed || 0) * 1.852);
    metrics.push({ distance, maximum, movingSeconds, stops });
  });
  span(positions.length - 1);
  events.forEach((event) => {
    const index = nearestIndex(positions, eventTime(event)),
      kind = eventKind(event),
      label = eventLabel(event);
    if (!kind) return;
    if (
      kind === "ignition" &&
      timeline.some(
        (item) =>
          item.kind === kind && item.start === index && item.label === label,
      )
    )
      return;
    timeline.push({
      id: `event-${event.id}`,
      kind,
      label,
      start: index,
      end: index,
      details: event.attributes?.alarm,
    });
  });
  return { metrics, timeline: timeline.sort((a, b) => a.start - b.start) };
}
