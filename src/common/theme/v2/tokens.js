export const colors = {
  primary: "#1E88FF",
  overlay: "rgba(10,25,47,0.4)",
  accent: "#19B5FF",
  background: "#F5F7FA",
  surface: "#FFFFFF",
  selected: "#EBF4FF",
  errorBorder: "#FECACA",
  subtleBorder: "#CBD5E1",
  emptyBackground: "#EDF6FF",
  emptyAccent: "#D8EFFF",
  text: "#0A192F",
  muted: "#64748B",
  border: "#E2E8F0",
  success: "#22C55E",
  warning: "#F59E0B",
  error: "#E53935",
  info: "#1E88FF",
};
export const spacing = { unit: 4, inner: 8, group: 16, section: 32, page: 40 };
export const typography = {
  fontFamily: 'Roboto, "Segoe UI", sans-serif',
  h1: { fontSize: 32, fontWeight: 700, letterSpacing: "-0.02em" },
  h2: { fontSize: 24, fontWeight: 600, letterSpacing: "-0.01em" },
  h3: { fontSize: 18, fontWeight: 600 },
  body1: { fontSize: 14, lineHeight: 1.5 },
  body2: { fontSize: 14, lineHeight: 1.5 },
  caption: { fontSize: 12, fontWeight: 500, letterSpacing: "0.05em" },
  kpi: { fontSize: 40, fontWeight: 700, fontVariantNumeric: "tabular-nums" },
};
export const shadows = {
  colorSelected: `0 0 0 2px ${colors.primary}, 0 0 0 4px ${colors.surface}, 0 0 0 5px ${colors.primary}`,
  colorOption: `0 0 0 1px ${colors.subtleBorder}`,
  sm: "0 1px 2px rgba(10,25,47,0.04)",
  md: "0 4px 12px rgba(10,25,47,0.06)",
  lg: "0 12px 32px rgba(10,25,47,0.08)",
  focus: "0 0 0 3px rgba(30,136,255,0.15)",
};
export const radii = { input: 8, card: 12, modal: 16, pill: 999 };
export const transitions = {
  hover: "150ms ease-out",
  panel: "250ms cubic-bezier(0.4,0,0.2,1)",
};
export const zIndex = { overlay: 10, drawer: 1200, modal: 1300, toast: 1400 };

export const badgeTones = {
  default: [colors.muted, "#F1F5F9"],
  neutral: [colors.muted, "#F1F5F9"],
  success: ["#15803D", "#DCFCE7"],
  warning: ["#92400E", "#FEF3C7"],
  error: ["#B91C1C", "#FEE2E2"],
  info: [colors.primary, colors.selected],
};
