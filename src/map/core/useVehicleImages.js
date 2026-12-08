import { useEffect } from "react";
import { rasterVehicle } from "./vehicleIcons";
export {
  vehicleColors,
  vehicleColorSafe,
  normalizeVehicleColor,
  svgToDataUrl,
  applyVehicleColor,
} from "./vehicleIcons";

export default function useVehicleImages(map) {
  useEffect(() => {
    let disposed = false;
    const pending = new Set();
    const missing = ({ id }) => {
      const match = /^vehicle-v3-(.+)-([\dA-F]{6})$/i.exec(id);
      if (!match || pending.has(id) || map.hasImage(id)) return;
      pending.add(id);
      rasterVehicle(match[1], "#" + match[2])
        .then(({ data, ratio }) => {
          if (!disposed && !map.hasImage(id))
            map.addImage(id, data, { pixelRatio: ratio, sdf: false });
        })
        .catch(() => {})
        .finally(() => pending.delete(id));
    };
    map.on("styleimagemissing", missing);
    return () => {
      disposed = true;
      map.off("styleimagemissing", missing);
    };
  }, [map]);
}
