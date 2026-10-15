export const metres = (a, b) => {
  const rad = Math.PI / 180,
    lat1 = a.lat * rad,
    lat2 = b.lat * rad,
    dlat = (b.lat - a.lat) * rad,
    dlng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dlat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dlng / 2) ** 2;
  return (
    6371008.8 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)))
  );
};
export function lineMeasure(coords) {
  const lengths = coords
    .slice(1)
    .map((c, i) =>
      metres(
        { lng: coords[i][0], lat: coords[i][1] },
        { lng: c[0], lat: c[1] },
      ),
    );
  return { lengths, total: lengths.reduce((a, b) => a + b, 0) };
}
export function nearestOnRoute(point, coords) {
  const { lengths, total } = lineMeasure(coords);
  let best = Infinity,
    progress = 0,
    covered = 0;
  const scale = (Math.PI * 6371008.8) / 180,
    cos = Math.cos((point.lat * Math.PI) / 180);
  for (let i = 1; i < coords.length; i++) {
    const a = {
        x: (coords[i - 1][0] - point.lng) * scale * cos,
        y: (coords[i - 1][1] - point.lat) * scale,
      },
      b = {
        x: (coords[i][0] - point.lng) * scale * cos,
        y: (coords[i][1] - point.lat) * scale,
      };
    const dx = b.x - a.x,
      dy = b.y - a.y,
      len = dx * dx + dy * dy,
      t = len ? Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / len)) : 0,
      dist = Math.hypot(a.x + t * dx, a.y + t * dy);
    if (dist < best) {
      best = dist;
      progress = total ? (covered + t * lengths[i - 1]) / total : 0;
    }
    covered += lengths[i - 1];
  }
  return { distance: best, progress };
}
export function autoCheckpoints(coords, radius = 150) {
  const { lengths, total } = lineMeasure(coords);
  return [0.2, 0.4, 0.6, 0.8, 1].map((fraction, index) => {
    const target = total * fraction;
    let covered = 0;
    for (let i = 0; i < lengths.length; i++) {
      if (covered + lengths[i] >= target || i === lengths.length - 1) {
        const part = lengths[i] ? (target - covered) / lengths[i] : 0;
        return {
          lat: coords[i][1] + (coords[i + 1][1] - coords[i][1]) * part,
          lng: coords[i][0] + (coords[i + 1][0] - coords[i][0]) * part,
          radius,
          label: `Control ${index + 1}`,
          fraction,
          generated: true,
        };
      }
      covered += lengths[i];
    }
    return null;
  });
}
export function scheduleWindow(schedule, now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Mexico_City",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  let day = Date.UTC(+parts.year, +parts.month - 1, +parts.day),
    minute = +parts.hour * 60 + +parts.minute;
  const offset =
    day +
    (minute * 60 + +parts.second) * 1000 -
    Math.floor(now.getTime() / 1000) * 1000;
  const parse = (s) => {
    const [h, m] = s.split(":").map(Number);
    return h * 60 + m;
  };
  const start = schedule ? parse(schedule.startTime) : 0,
    end = schedule ? parse(schedule.endTime) : 1440,
    overnight = end <= start;
  if (schedule && overnight && minute < end) day -= 86400000;
  const weekday = new Date(day).getUTCDay() || 7,
    allowed = !schedule || schedule.days.includes(weekday);
  const from = day + start * 60000 - offset,
    to = day + (end + (overnight ? 1440 : 0)) * 60000 - offset;
  return {
    key: new Date(from).toISOString(),
    from,
    to,
    active: allowed && now.getTime() >= from && now.getTime() < to,
  };
}
