const files = import.meta.glob("../../resources/icons/vehicles/v2/*.svg", {
  query: "?raw",
  import: "default",
  eager: true,
});
export const vehicleTypes = [
  "sedan",
  "pickup",
  "moto-sport",
  "moto-box",
  "truck-box",
  "truck-dump",
  "bus",
  "truck-trailer",
  "crane",
  "excavator",
  "bulldozer",
  "grader",
  "mining-truck",
];
export const vehicleColors = [
  "#0A76C4",
  "#E53935",
  "#43A047",
  "#FB8C00",
  "#546E7A",
  "#212121",
  "#ECEFF1",
];
const svgs = Object.fromEntries(
  Object.entries(files).map(([name, value]) => [
    name.split("/").at(-1).replace(".svg", ""),
    value,
  ]),
);
const aliases = {
  car: "sedan",
  suv: "pickup",
  van: "truck-box",
  truck: "truck-box",
  truck_light: "truck-box",
  truck_heavy: "truck-trailer",
  motorcycle: "moto-sport",
  scooter: "moto-box",
  trailer: "truck-trailer",
  tractor: "bulldozer",
  camper: "truck-box",
  tram: "bus",
  train: "bus",
};
export const normalizeVehicleType = (type) =>
  vehicleTypes.includes(type) ? type : aliases[type] || "sedan";
export const normalizeVehicleColor = (color = "#0A76C4") =>
  /^#?[\da-f]{6}$/i.test(color)
    ? "#" + String(color).replace("#", "").toUpperCase()
    : "#0A76C4";
export const vehicleColorSafe = (color) =>
  normalizeVehicleColor(color).slice(1);
export const vehicleSizes = [0.5, 0.75, 1, 1.25, 1.5];
export const normalizeVehicleSize = (size) =>
  vehicleSizes.includes(size) ? size : 1;
export const applyVehicleColor = (svg, color) =>
  svg.replaceAll("currentColor", normalizeVehicleColor(color));
export const svgToDataUrl = (svg, color) =>
  "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(applyVehicleColor(svg, color));
export const vehicleDataUrl = (type, color) =>
  svgToDataUrl(svgs[normalizeVehicleType(type)], color);
const cache = new Map();
export const rasterVehicle = (type, color) => {
  const ratio = Math.min(window.devicePixelRatio || 1, 3),
    key = `${type}-${color}`;
  const previous = cache.get(key);
  if (previous?.ratio === ratio) return previous.promise;
  const promise = new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 64 * ratio;
      canvas.height = 64 * ratio;
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve({
        data: context.getImageData(0, 0, canvas.width, canvas.height),
        ratio,
      });
    };
    image.onerror = () => {
      cache.delete(key);
      reject(new Error("Vehicle raster failed"));
    };
    image.src = vehicleDataUrl(type, color);
  });
  cache.set(key, { ratio, promise });
  return promise;
};
