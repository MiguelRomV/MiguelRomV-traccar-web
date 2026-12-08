import { GlobalStyles } from "@mui/material";
import {
  colors,
  radii,
  shadows,
  transitions,
} from "../../common/theme/v2/tokens";

// Background SVGs work in older System WebView versions without CSS mask support.
const mask = (paths) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#243447" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`)}")`;
const glyphs = {
  "zoom-in": mask('<path d="M12 5v14M5 12h14"/>'),
  "zoom-out": mask('<path d="M5 12h14"/>'),
  compass: mask('<path d="m12 3 7 18-7-4-7 4Z"/><path d="M12 3v14"/>'),
  geolocate: mask(
    '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/>',
  ),
};

export const mapControlButtonStyles = {
  width: 40,
  height: 40,
  minWidth: 40,
  minHeight: 40,
  padding: 8,
  touchAction: "manipulation",
  border: 0,
  borderRadius: radii.input,
  color: colors.text,
  backgroundColor: colors.surface,
  transition: `background-color ${transitions.hover}, color ${transitions.hover}`,
  "&:hover": { backgroundColor: colors.background },
  "&:active, &.active, &[aria-pressed='true']": {
    color: colors.primary,
    backgroundColor: colors.selected,
  },
  "&:focus-visible": {
    outline: `2px solid ${colors.primary}`,
    outlineOffset: 2,
  },
  "&:disabled": { color: colors.muted, opacity: 0.5 },
  "@media (max-width:767px)": {
    width: 44,
    height: 44,
    minWidth: 44,
    minHeight: 44,
  },
};

export default function MapControlStyles() {
  return (
    <GlobalStyles
      styles={{
        ".vigila-map-controls .maplibregl-ctrl-group:empty": {
          display: "none",
        },
        ".vigila-map-controls .maplibregl-ctrl-group:not(:empty)": {
          display: "flex",
          flexDirection: "column",
          gap: 4,
          padding: 4,
          borderRadius: radii.card,
          backgroundColor: colors.surface,
          boxShadow: shadows.md,
        },
        ".vigila-map-controls .maplibregl-ctrl-group button": {
          ...mapControlButtonStyles,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        },
        ".vigila-map-controls .maplibregl-ctrl-group button + button": {
          borderTop: 0,
        },
        ".vigila-map-controls .maplibregl-ctrl-group svg": {
          width: 24,
          height: 24,
          display: "block",
          flexShrink: 0,
          fill: "currentColor",
          pointerEvents: "none",
        },
        ...Object.fromEntries(
          Object.entries(glyphs).map(([name, image]) => [
            `.vigila-map-controls .maplibregl-ctrl-${name} .maplibregl-ctrl-icon`,
            {
              width: 24,
              height: 24,
              backgroundImage: image,
              backgroundColor: "transparent",
              backgroundSize: "contain",
              backgroundRepeat: "no-repeat",
              backgroundPosition: "center",
              maskImage: "none",
            },
          ]),
        ),
        ".vigila-map-controls .maplibregl-ctrl-geolocate-active": {
          color: colors.primary,
          backgroundColor: colors.selected,
        },
        "@media (max-width:767px)": {
          ".vigila-map-controls .maplibregl-ctrl-top-right": {
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: 4,
            top: 8,
            right: 8,
          },
          ".vigila-map-controls .maplibregl-ctrl-top-right > .maplibregl-ctrl":
            {
              float: "none",
              margin: 0,
            },
        },
      }}
    />
  );
}
