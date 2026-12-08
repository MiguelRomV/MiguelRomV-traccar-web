import { createTheme } from "@mui/material/styles";
import dimensions from "../dimensions";
import legacyComponents from "../components";
import {
  colors,
  typography,
  shadows,
  radii,
  transitions,
  zIndex,
} from "./tokens";
export const getPreferredMode = () => "light";
export default function createV2Theme(direction = "ltr") {
  return createTheme({
    direction,
    dimensions,
    spacing: 8,
    zIndex,
    shape: { borderRadius: radii.input },
    typography: {
      ...typography,
      button: { fontSize: 14, fontWeight: 600, textTransform: "none" },
    },
    palette: {
      mode: "light",
      primary: { main: colors.primary },
      secondary: { main: colors.accent },
      geometry: { main: colors.primary },
      neutral: { main: colors.muted },
      alwaysDark: { main: colors.text },
      background: { default: colors.background, paper: colors.surface },
      text: { primary: colors.text, secondary: colors.muted },
      divider: colors.border,
      success: { main: colors.success },
      warning: { main: colors.warning },
      error: { main: colors.error },
      info: { main: colors.info },
    },
    components: {
      ...legacyComponents,
      MuiCssBaseline: {
        styleOverrides: {
          body: { background: colors.background },
          "*:focus-visible": {
            outline: "3px solid rgba(30,136,255,.35)",
            outlineOffset: 2,
          },
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: {
            borderRadius: 8,
            minHeight: 40,
            padding: "8px 16px",
            transition: transitions.hover,
            "&:focus-visible": { boxShadow: shadows.focus },
          },
          contained: {
            boxShadow: shadows.sm,
            "&:hover": { boxShadow: shadows.md },
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          rounded: { borderRadius: 12 },
          elevation1: { boxShadow: shadows.md },
        },
      },
      MuiCard: {
        styleOverrides: {
          root: { border: "1px solid " + colors.border, boxShadow: shadows.md },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            backgroundColor: colors.surface,
            borderRadius: 8,
            transition: transitions.hover,
            "&.Mui-focused": { boxShadow: shadows.focus },
          },
          notchedOutline: { borderColor: colors.border },
        },
      },
      MuiDialog: {
        styleOverrides: { paper: { borderRadius: 16, boxShadow: shadows.lg } },
      },
      MuiBackdrop: {
        styleOverrides: { root: { backgroundColor: "rgba(10,25,47,.4)" } },
      },
      MuiTabs: {
        styleOverrides: {
          root: { minHeight: 48 },
          indicator: {
            height: 3,
            borderRadius: 3,
            transition: transitions.panel,
          },
        },
      },
      MuiTab: {
        styleOverrides: {
          root: { minHeight: 48, textTransform: "none", fontWeight: 600 },
        },
      },
      MuiTableCell: {
        styleOverrides: {
          root: { padding: "16px", borderColor: colors.border },
          head: {
            backgroundColor: "#F8FAFC",
            color: colors.muted,
            fontWeight: 600,
            fontSize: 12,
            letterSpacing: ".03em",
          },
        },
      },
      MuiTableRow: {
        styleOverrides: {
          root: {
            transition: transitions.hover,
            "&.MuiTableRow-hover:hover": { backgroundColor: "#F0F7FF" },
          },
        },
      },
      MuiTooltip: { defaultProps: { arrow: true } },
      MuiChip: {
        styleOverrides: { root: { borderRadius: 999, fontWeight: 500 } },
      },
    },
  });
}
