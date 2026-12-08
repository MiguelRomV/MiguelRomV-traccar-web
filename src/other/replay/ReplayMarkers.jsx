import { useCallback, useEffect, useMemo, useRef } from "react";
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
  vehicleSize = 1,
  onSelect,
}) {
  const popupRef = useRef();
  const activePopupRef = useRef(false);
  const latestRef = useRef();
  latestRef.current = { current, deviceName, onSelect, vehicleSize };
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
      if (!kind) return;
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
  const show = useCallback((event, activePoint = false) => {
    const { current, deviceName } = latestRef.current;
    popupRef.current?.remove();
    activePopupRef.current = activePoint;
    const content = document.createElement("div");
    content.style.cssText =
      "font:12px Roboto, sans-serif;line-height:1.6;max-width:260px";
    const lines = activePoint
      ? [
          deviceName || "Vehículo",
          new Date(current.fixTime).toLocaleString(),
          `${((current.speed || 0) * 1.852).toFixed(1)} km/h`,
          current.address ||
            `Dirección: ${Math.round(current.course || 0)}° · ${current.latitude.toFixed(5)}, ${current.longitude.toFixed(5)}`,
        ]
      : [
          event.features[0].properties.details,
          event.features[0].properties.time,
        ];
    lines.forEach((line, i) => {
      const row = document.createElement(i === 0 ? "strong" : "div");
      row.textContent = line;
      row.style.display = "block";
      content.appendChild(row);
    });
    popupRef.current = new Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 22,
      maxWidth: "300px",
    })
      .setLngLat(event.lngLat)
      .setDOMContent(content)
      .addTo(map);
    popupRef.current.getElement().style.pointerEvents = "none";
  }, []);
  // Listen on the canvas, not the small circle underneath the vehicle symbol.
  // Finish after delegated layer handlers so stop/event hover cannot replace it.
  useEffect(() => {
    let frame;
    const leave = () => {
      cancelAnimationFrame(frame);
      popupRef.current?.remove();
      activePopupRef.current = false;
    };
    const move = (event) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const { current, vehicleSize } = latestRef.current;
        if (!current) return;
        const coordinates = toMapCoordinates(
          current.longitude,
          current.latitude,
        );
        const point = map.project(coordinates);
        const radius = 20 * vehicleSize;
        if (
          Math.abs(event.point.x - point.x) <= radius &&
          Math.abs(event.point.y - point.y) <= radius
        ) {
          if (!activePopupRef.current || !popupRef.current?.isOpen())
            show({ lngLat: coordinates }, true);
        } else if (activePopupRef.current) leave();
      });
    };
    const canvas = map.getCanvas();
    map.on("mousemove", move);
    map.on("movestart", leave);
    canvas.addEventListener("mouseleave", leave);
    return () => {
      map.off("mousemove", move);
      map.off("movestart", leave);
      canvas.removeEventListener("mouseleave", leave);
      leave();
    };
  }, [show]);
  useEffect(() => {
    if (activePopupRef.current) {
      popupRef.current?.remove();
      activePopupRef.current = false;
    }
  }, [current]);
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
      },
    ],
    layersDeps: [],
    data: { type: "FeatureCollection", features: active },
    dataDeps: [active],
  });
  return null;
}
