import { useEffect, useMemo, useRef } from "react";
import { Popup } from "maplibre-gl";
import useMapLayer from "../../map/core/useMapLayer";
import { toMapCoordinates } from "../../map/core/mapUtil";
import { map } from "../../map/core/MapView";
import {
  eventColors,
  eventKind,
  eventLabel,
  eventTime,
  nearestIndex,
} from "./replayData";

export default function ReplayMarkers({
  positions,
  events,
  current,
  deviceName,
  onSelect,
}) {
  const popupRef = useRef();
  const latestRef = useRef();
  latestRef.current = { current, deviceName, onSelect };
  useEffect(() => () => popupRef.current?.remove(), []);
  const features = useMemo(() => {
    if (!positions.length) return [];
    const points = [];
    const add = (point, index, label, color, details, active = false) =>
      points.push({
        type: "Feature",
        geometry: {
          type: "Point",
          coordinates: toMapCoordinates(point.longitude, point.latitude),
        },
        properties: {
          index,
          label,
          color,
          details,
          active,
          time: new Date(point.fixTime).toLocaleString(),
        },
      });
    positions.forEach((point, index) => {
      if (point.speed === 0 && (index === 0 || positions[index - 1].speed > 0))
        add(point, index, "P", "#FB8C00", point.address || "Detenido");
    });
    events.forEach((event) => {
      const index = nearestIndex(positions, eventTime(event)),
        kind = eventKind(event);
      add(
        positions[index],
        index,
        kind === "ignition" ? "I" : "!",
        eventColors[kind],
        eventLabel(event),
      );
    });
    add(positions[0], 0, "A", "#22C55E", "Inicio del recorrido");
    add(
      positions.at(-1),
      positions.length - 1,
      "B",
      "#E53935",
      "Fin del recorrido",
    );
    return points;
  }, [events, positions]);
  const active = useMemo(
    () =>
      current
        ? [
            {
              type: "Feature",
              geometry: {
                type: "Point",
                coordinates: toMapCoordinates(
                  current.longitude,
                  current.latitude,
                ),
              },
              properties: {},
            },
          ]
        : [],
    [current],
  );
  const show = (event, activePoint = false) => {
    const { current, deviceName } = latestRef.current;
    popupRef.current?.remove();
    const content = document.createElement("div");
    content.style.cssText =
      "font:12px Roboto, sans-serif;line-height:1.6;max-width:260px";
    content.textContent = activePoint
      ? `${deviceName || "Vehículo"} · ${new Date(current.fixTime).toLocaleString()} · ${((current.speed || 0) * 1.852).toFixed(1)} km/h · ${current.address || `${current.latitude.toFixed(5)}, ${current.longitude.toFixed(5)}`}`
      : `${event.features[0].properties.details} · ${event.features[0].properties.time}`;
    popupRef.current = new Popup({ closeButton: false, offset: 14 })
      .setLngLat(event.lngLat)
      .setDOMContent(content)
      .addTo(map);
  };
  useMapLayer({
    layers: [
      {
        key: "circle",
        type: "circle",
        paint: {
          "circle-radius": 10,
          "circle-color": ["get", "color"],
          "circle-stroke-color": "#FFFFFF",
          "circle-stroke-width": 2,
        },
        on: {
          click: (e) =>
            latestRef.current.onSelect(Number(e.features[0].properties.index)),
          mouseenter: (e) => show(e),
          mouseleave: () => popupRef.current?.remove(),
        },
      },
      {
        key: "label",
        type: "symbol",
        layout: {
          "text-field": ["get", "label"],
          "text-size": 12,
          "text-allow-overlap": true,
        },
        paint: { "text-color": "#FFFFFF" },
      },
    ],
    layersDeps: [],
    data: { type: "FeatureCollection", features },
    dataDeps: [features],
  });
  useMapLayer({
    layers: [
      {
        key: "current",
        type: "circle",
        paint: {
          "circle-radius": 8,
          "circle-color": "#1E88FF",
          "circle-stroke-color": "#FFFFFF",
          "circle-stroke-width": 3,
        },
        on: {
          mouseenter: (e) => show(e, true),
          mouseleave: () => popupRef.current?.remove(),
        },
      },
    ],
    layersDeps: [],
    data: { type: "FeatureCollection", features: active },
    dataDeps: [active],
  });
  return null;
}
