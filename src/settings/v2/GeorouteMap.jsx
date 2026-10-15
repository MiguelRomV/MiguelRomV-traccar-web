import { useEffect, useRef } from "react";
import { Button, Stack, Typography } from "@mui/material";
import { Marker, Popup, LngLatBounds } from "maplibre-gl";
import turfCircle from "@turf/circle";
import MapView, { map, useMapReady } from "../../map/core/MapView";
import useMapLayer from "../../map/core/useMapLayer";
import { toMapCoordinates, fromMapCoordinates } from "../../map/core/mapUtil";
function Contents({
  geometry,
  checkpoints,
  waypoints,
  origin,
  destination,
  adding,
  onChange,
  onEndpoint,
  picking,
  onPick,
}) {
  const latestRef = useRef({
    waypoints,
    onChange,
    origin,
    destination,
    onEndpoint,
    adding,
    picking,
    onPick,
  });
  latestRef.current = {
    waypoints,
    onChange,
    origin,
    destination,
    onEndpoint,
    adding,
    picking,
    onPick,
  };
  const boundsRef = useRef("");
  useMapLayer({
    layersDeps: [],
    dataDeps: [geometry, checkpoints],
    layers: [
      {
        key: "line",
        type: "line",
        filter: ["==", ["geometry-type"], "LineString"],
        paint: { "line-color": "#43A047", "line-width": 5 },
      },
      {
        key: "circles",
        type: "fill",
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "fill-color": "#43A047", "fill-opacity": 0.12 },
      },
    ],
    data: {
      type: "FeatureCollection",
      features: [
        ...(geometry
          ? [
              {
                type: "Feature",
                properties: {},
                geometry: {
                  ...geometry,
                  coordinates: geometry.coordinates.map((c) =>
                    toMapCoordinates(c[0], c[1]),
                  ),
                },
              },
            ]
          : []),
        ...checkpoints.map((cp) =>
          turfCircle(toMapCoordinates(cp.lng, cp.lat), cp.radius, {
            units: "meters",
            steps: 32,
          }),
        ),
      ],
    },
  });
  useEffect(() => {
    if (!geometry?.coordinates?.length) return;
    const coords = geometry.coordinates,
      key = [coords[0], coords.at(-1)].join("|");
    if (boundsRef.current === key) return;
    boundsRef.current = key;
    const bounds = coords.reduce(
      (b, c) => b.extend(toMapCoordinates(c[0], c[1])),
      new LngLatBounds(),
    );
    map.fitBounds(bounds, { padding: 45, maxZoom: 15, duration: 0 });
  }, [geometry]);
  useEffect(() => {
    const markers = [],
      popups = [];
    const add = (point, label, color, draggable, drag, click) => {
      if (!Number.isFinite(point?.lat) || !Number.isFinite(point?.lng)) return;
      const el = document.createElement("button");
      el.type = "button";
      el.textContent = label;
      el.title = label;
      el.setAttribute(
        "aria-label",
        label.startsWith("P") ? "Punto de paso " + label.slice(1) : label,
      );
      Object.assign(el.style, {
        border: "2px solid white",
        borderRadius: "50%",
        width: draggable ? "44px" : "28px",
        height: draggable ? "44px" : "28px",
        background: color,
        zIndex: draggable ? "3" : "1",
        color: "white",
        fontWeight: "bold",
        cursor: draggable ? "grab" : "default",
      });
      const marker = new Marker({ element: el, draggable })
        .setLngLat(toMapCoordinates(point.lng, point.lat))
        .addTo(map);
      markers.push(marker);
      if (drag)
        marker.on("dragend", () => {
          const p = marker.getLngLat(),
            [lng, lat] = fromMapCoordinates(p.lng, p.lat);
          drag({ lat, lng, label: point.label || label });
        });
      if (click)
        el.onclick = (e) => {
          e.stopPropagation();
          click(marker);
        };
    };
    add(origin, "O", "#2e7d32", Boolean(onEndpoint), (p) =>
      latestRef.current.onEndpoint?.("origin", p),
    );
    add(destination, "D", "#c62828", Boolean(onEndpoint), (p) =>
      latestRef.current.onEndpoint?.("destination", p),
    );
    waypoints.forEach((p, i) =>
      add(
        p,
        "P" + (i + 1),
        "#2E7D32",
        Boolean(onChange),
        (p) =>
          latestRef.current.onChange?.(
            latestRef.current.waypoints.map((old, index) =>
              index === i ? p : old,
            ),
          ),
        onChange
          ? (marker) => {
              const button = document.createElement("button");
              button.type = "button";
              button.textContent = "Eliminar punto de paso " + (i + 1);
              button.onclick = () => {
                void latestRef.current.onChange?.(
                  latestRef.current.waypoints.filter(
                    (_p, index) => index !== i,
                  ),
                );
                popup.remove();
              };
              const popup = new Popup()
                .setLngLat(marker.getLngLat())
                .setDOMContent(button)
                .addTo(map);
              popups.push(popup);
            }
          : null,
      ),
    );
    checkpoints.forEach((p, i) => add(p, String(i + 1), "#1b5e20", false));
    return () => {
      markers.forEach((m) => m.remove());
      popups.forEach((p) => p.remove());
    };
  }, [origin, destination, waypoints, checkpoints, onChange, onEndpoint]);
  useEffect(() => {
    const click = (e) => {
      if (!latestRef.current.adding && !latestRef.current.picking) return;
      const [lng, lat] = fromMapCoordinates(e.lngLat.lng, e.lngLat.lat);
      if (latestRef.current.picking) {
        latestRef.current.onPick?.({ lat, lng, label: "Ubicación en el mapa" });
        return;
      }
      void latestRef.current.onChange?.([
        ...latestRef.current.waypoints,
        { lat, lng, label: "Punto de paso" },
      ]);
    };
    map.on("click", click);
    return () => map.off("click", click);
  }, []);
  return null;
}
export default function GeorouteMap(props) {
  const ready = useMapReady();
  return (
    <Stack gap={1}>
      {props.onChange && (
        <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
          <Button
            disabled={!ready}
            onClick={props.onToggleAdding}
            variant={props.adding ? "contained" : "outlined"}
          >
            {props.adding ? "Haz clic en el mapa" : "Añadir waypoint"}
          </Button>
          <Typography variant="caption" sx={{ flex: "1 1 180px", minWidth: 0 }}>
            Arrastra los puntos; haz clic para eliminarlos.
          </Typography>
        </Stack>
      )}
      <div
        style={{
          height: props.compact ? 260 : 360,
          minHeight: props.compact ? 220 : 280,
          position: "relative",
        }}
      >
        <MapView>
          <Contents {...props} />
        </MapView>
      </div>
    </Stack>
  );
}
