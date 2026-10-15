import { insideGeofence } from "./georoute-geofences.js";
import {
  metres,
  nearestOnRoute,
  scheduleWindow,
  lineMeasure,
} from "./georoute-geometry.js";
export function advanceRoute(route, previous, position, now = new Date()) {
  const window = scheduleWindow(route.schedule, now),
    key = window.key + ":" + route.revision,
    time = now.getTime(),
    events = [];
  let state = previous ? JSON.parse(JSON.stringify(previous)) : null,
    expired = null;
  const event = (type, metadata = {}, s = state) =>
    events.push({
      type,
      latitude: position?.latitude ?? null,
      longitude: position?.longitude ?? null,
      metadata: { windowKey: s?.windowKey, ...metadata },
    });
  if (state?.windowKey !== key) {
    if (state && !state.finished) {
      expired = { ...state, finished: true, status: "timeout" };
      event("timeout", { reason: "window_ended_or_route_changed" }, expired);
    }
    state = window.active
      ? {
          windowKey: key,
          scheduleEnd: window.to,
          windowStart: window.from,
          status: "waiting",
          hits: [],
          missed: [],
          finished: false,
        }
      : null;
  }
  if (!state || state.finished) return { state, expired, events };
  if (time >= state.scheduleEnd) {
    state.status = "timeout";
    state.finished = true;
    event("timeout", {
      reason: state.startedAt ? "destination_not_reached" : "route_not_started",
    });
    return { state, expired, events };
  }
  const fix = Date.parse(position?.fixTime),
    fresh =
      position?.valid !== false &&
      Number.isFinite(fix) &&
      fix >= window.from &&
      fix <= time + 60000 &&
      time - fix <= 300000;
  state.dataStatus = fresh ? "current" : "stale";
  if (
    fresh &&
    String(position.id) !== String(state.lastPositionId) &&
    (!state.lastFixTime || fix >= Date.parse(state.lastFixTime))
  ) {
    const point = {
        lat: Number(position.latitude),
        lng: Number(position.longitude),
        altitude: Number(position.altitude || 0),
      },
      origin = { lat: Number(route.origin_lat), lng: Number(route.origin_lng) },
      destination = {
        lat: Number(route.destination_lat),
        lng: Number(route.destination_lng),
      },
      endpointRadius = Math.min(
        150,
        route.deviation_radius_m,
        Math.max(30, metres(origin, destination) / 3),
      );
    const originInside = route.origin_geofence_id
      ? insideGeofence(route.originGeofence, point)
      : metres(point, origin) <= endpointRadius;
    const destinationInside = route.dest_geofence_id
      ? insideGeofence(route.destinationGeofence, point)
      : metres(point, destination) <= endpointRadius;
    const enteredOrigin = originInside && state.originInside !== true,
      enteredDestination =
        destinationInside && state.destinationInside !== true;
    state.originInside = originInside;
    state.destinationInside = destinationInside;
    if (
      !state.startedAt &&
      (route.origin_geofence_id ? enteredOrigin : originInside)
    ) {
      state.startedAt = new Date(fix).toISOString();
      state.status = "on_route";
      event("started");
    }
    if (state.startedAt) {
      if (
        route.origin_geofence_id
          ? !originInside
          : metres(point, origin) >
            Math.min(
              endpointRadius * 1.5,
              metres(origin, destination) / 2 || endpointRadius * 1.5,
            )
      )
        state.hasDeparted = true;
      const nearest = nearestOnRoute(point, route.route_geometry.coordinates),
        away = nearest.distance > route.deviation_radius_m,
        wasAway = state.deviated;
      state.distanceFromRouteM = Math.round(nearest.distance);
      state.progress = Math.round(nearest.progress * 1000) / 10;
      if (away) {
        const allowed =
          !state.lastDeviationAt ||
          time - Date.parse(state.lastDeviationAt) >= 600000;
        if (!wasAway || allowed)
          event("deviated", {
            distanceM: Math.round(nearest.distance),
            alertSuppressed: !allowed,
          });
        if (allowed) state.lastDeviationAt = now.toISOString();
        state.deviated = true;
        state.status = "deviated";
      } else {
        if (wasAway) event("resumed");
        state.deviated = false;
        state.status = state.lateSent ? "late" : "on_route";
        const total = lineMeasure(route.route_geometry.coordinates).total;
        route.checkpoints.forEach((cp, index) => {
          if (state.hits.includes(index) || state.missed.includes(index))
            return;
          if ((cp.fraction ?? 0) >= 0.98 && !state.hasDeparted) return;
          const crossed =
            state.lastPoint &&
            fix - Date.parse(state.lastFixTime) <= 120000 &&
            nearestOnRoute(cp, [
              [state.lastPoint.lng, state.lastPoint.lat],
              [point.lng, point.lat],
            ]).distance <= cp.radius;
          if (
            cp.geofenceId
              ? insideGeofence(cp.geofenceShape, point)
              : metres(point, cp) <= cp.radius || crossed
          ) {
            state.hits.push(index);
            event("checkpoint_hit", { checkpoint: index + 1, label: cp.label });
          } else if (
            nearest.progress >
            (cp.fraction ??
              nearestOnRoute(cp, route.route_geometry.coordinates).progress) +
              Math.max(cp.radius / total, 0.02)
          ) {
            state.missed.push(index);
            event("checkpoint_missed", {
              checkpoint: index + 1,
              label: cp.label,
            });
          }
        });
      }
      if (
        state.hasDeparted &&
        (route.dest_geofence_id ? enteredDestination : destinationInside)
      ) {
        route.checkpoints.forEach((cp, index) => {
          if (!state.hits.includes(index) && !state.missed.includes(index)) {
            state.missed.push(index);
            event("checkpoint_missed", {
              checkpoint: index + 1,
              label: cp.label,
              reason: "destination_reached_without_checkpoint",
            });
          }
        });
        state.status = "arrived";
        state.arrivedAt = new Date(fix).toISOString();
        state.finished = true;
        event("arrived");
      }
    }
    state.lastPositionId = String(position.id);
    state.lastFixTime = new Date(fix).toISOString();
    state.lastPoint = point;
  }
  if (
    state.startedAt &&
    !state.finished &&
    !state.lateSent &&
    time - Date.parse(state.startedAt) >
      (route.expected_duration_min + route.tolerance_min) * 60000
  ) {
    state.lateSent = true;
    if (!state.deviated) state.status = "late";
    event("late", {
      expectedDurationMin: route.expected_duration_min,
      toleranceMin: route.tolerance_min,
      positionStale: !fresh,
    });
  }
  return { state, expired, events };
}
