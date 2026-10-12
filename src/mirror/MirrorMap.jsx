import { useEffect, useMemo, useRef } from "react";
import { useSelector } from "react-redux";
import { Map, Marker, NavigationControl } from "maplibre-gl";
import { vehicleDataUrl, normalizeVehicleSize } from "../map/core/vehicleIcons";
import { colors } from "../common/theme/v2/tokens";
import { mirrorMapStyle, mirrorTileRequest } from "./mapStyle";
import "maplibre-gl/dist/maplibre-gl.css";
import MapControlStyles from "../map/control/MapControlStyles";
export default function MirrorMap({ devices, track = [], current }) {
  const containerRef = useRef(null),
    mapRef = useRef(null);
  const server = useSelector((s) => s.session.server);
  const style = useMemo(() => mirrorMapStyle(server), [server]);
  useEffect(() => {
    const map = new Map({
      container: containerRef.current,
      style: style.style,
      transformRequest: (url, type) => ({
        ...style.transformRequest?.(url, type),
        ...mirrorTileRequest(style.transformRequest?.(url, type)?.url || url),
      }),
      center: [-99.14, 19.43],
      zoom: 5,
    });
    map.addControl(new NavigationControl(), "top-right");
    mapRef.current = map;
    const resize = new ResizeObserver(() => map.resize());
    resize.observe(containerRef.current);
    return () => {
      resize.disconnect();
      mapRef.current = null;
      map.remove();
    };
  }, [style]);
  useEffect(() => {
    const map = mapRef.current,
      markers = [];
    const draw = () => {
      const points = [];
      devices.forEach((d) => {
        const p = current?.deviceId === d.id ? current : d.position;
        if (!p || !Number.isFinite(p.longitude) || !Number.isFinite(p.latitude))
          return;
        const img = document.createElement("img");
        img.src = vehicleDataUrl(
          d.attributes?.vehicleType || d.category,
          d.attributes?.vehicleColor,
        );
        img.alt = d.name;
        img.width = 48 * normalizeVehicleSize(d.attributes?.vehicleSize);
        img.height = img.width;
        markers.push(
          new Marker({ element: img })
            .setLngLat([p.longitude, p.latitude])
            .addTo(map),
        );
        points.push([p.longitude, p.latitude]);
      });
      if (map.getLayer("mirror-track")) map.removeLayer("mirror-track");
      if (map.getSource("mirror-track")) map.removeSource("mirror-track");
      if (track.length > 1) {
        const coordinates = track
          .filter(
            (p) => Number.isFinite(p.longitude) && Number.isFinite(p.latitude),
          )
          .map((p) => [p.longitude, p.latitude]);
        map.addSource("mirror-track", {
          type: "geojson",
          data: {
            type: "Feature",
            properties: {},
            geometry: { type: "LineString", coordinates },
          },
        });
        map.addLayer({
          id: "mirror-track",
          type: "line",
          source: "mirror-track",
          paint: { "line-color": colors.primary, "line-width": 4 },
        });
        points.push(...coordinates);
      }
      if (points.length) {
        const bounds = points.reduce(
          (b, p) => [
            [Math.min(b[0][0], p[0]), Math.min(b[0][1], p[1])],
            [Math.max(b[1][0], p[0]), Math.max(b[1][1], p[1])],
          ],
          [points[0], points[0]],
        );
        map.fitBounds(bounds, { padding: 60, maxZoom: 15, duration: 0 });
      }
    };
    if (map.isStyleLoaded()) draw();
    else map.once("load", draw);
    return () => {
      map.off("load", draw);
      markers.forEach((m) => m.remove());
    };
  }, [devices, track, current, style]);
  return (
    <>
      <MapControlStyles />
      <div
        ref={containerRef}
        className="vigila-map-controls"
        aria-label="Mapa del enlace espejo"
        style={{ width: "100%", height: "100%", minHeight: 0 }}
      />
    </>
  );
}
