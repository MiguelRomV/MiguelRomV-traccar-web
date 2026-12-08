export const normalizeVehicleColor = (color = "#0A76C4") =>
  /^#?[\da-f]{6}$/i.test(color)
    ? "#" + String(color).replace("#", "").toUpperCase()
    : "#0A76C4";

const channels = (color) =>
  color
    .slice(1)
    .match(/../g)
    .map((v) => parseInt(v, 16));

export const applyVehicleColor = (svg, color) => {
  const target = normalizeVehicleColor(color);
  const base = /data-body-color="(#[\da-f]{6})"/i.exec(svg)?.[1];
  if (!base) return svg.replaceAll("currentColor", target);
  const original = channels(base);
  const selected = channels(target);
  return svg
    .replace(
      /(\.paint-(?:light|dark|deep|shine)\{fill:)(#[\da-f]{6})/gi,
      (_, prefix, tone) => {
        const result = channels(tone).map((value, i) => {
          const b = original[i];
          const c = selected[i];
          const shifted =
            value >= b
              ? c + (255 - c) * (b === 255 ? 0 : (value - b) / (255 - b))
              : (c * value) / b;
          return Math.round(shifted).toString(16).padStart(2, "0");
        });
        return prefix + "#" + result.join("").toUpperCase();
      },
    )
    .replaceAll("currentColor", target);
};
