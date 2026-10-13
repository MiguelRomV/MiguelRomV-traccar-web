import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { IconButton, Paper, Tooltip, useTheme } from "@mui/material";
import { makeStyles } from "tss-react/mui";
import PrintOutlinedIcon from "@mui/icons-material/PrintOutlined";
import FullscreenOutlinedIcon from "@mui/icons-material/FullscreenOutlined";
import PolylineOutlinedIcon from "@mui/icons-material/PolylineOutlined";
import RouteOutlinedIcon from "@mui/icons-material/RouteOutlined";
import LabelOutlinedIcon from "@mui/icons-material/LabelOutlined";
import TrafficOutlinedIcon from "@mui/icons-material/TrafficOutlined";
import StreetviewOutlined from "@mui/icons-material/StreetviewOutlined";
import { useTranslation } from "../../common/components/LocalizationProvider";
import { map } from "../core/MapView";
import { colors, radii, shadows } from "../../common/theme/v2/tokens";
import { mapControlButtonStyles } from "./MapControlStyles";

const useStyles = makeStyles()(() => ({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    padding: 4,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
    boxShadow: shadows.md,
    "@media (max-width:767px)": {
      display: "grid",
      gridTemplateColumns: "repeat(2, 44px)",
    },
  },
  button: mapControlButtonStyles,
  active: { color: colors.primary, backgroundColor: colors.selected },
}));

const MapActionToolbar = ({
  routesVisible,
  setRoutesVisible,
  labelsVisible,
  setLabelsVisible,
  geofenceActive,
  setGeofenceActive,
  trafficAvailable,
  trafficVisible,
  setTrafficVisible,
  streetViewOpen,
  streetViewAvailable,
  toggleStreetView,
}) => {
  const { classes } = useStyles();
  const t = useTranslation();
  const theme = useTheme();
  const [container] = useState(() => document.createElement("div"));
  useEffect(() => {
    container.className = "maplibregl-ctrl vigila-action-controls";
    const control = {
      onAdd: () => container,
      onRemove: () => container.remove(),
    };
    map.addControl(
      control,
      theme.direction === "rtl" ? "top-left" : "top-right",
    );
    return () => map.removeControl(control);
  }, [container, theme.direction]);
  const fullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      map.getContainer().requestFullscreen();
    }
  };

  const items = [
    {
      title: streetViewAvailable
        ? "Imágenes de calle"
        : "Selecciona un vehículo para ver imágenes de calle",
      Icon: StreetviewOutlined,
      action: toggleStreetView,
      active: streetViewOpen,
      disabled: !streetViewAvailable,
    },
    {
      title: t("sharedPrint"),
      Icon: PrintOutlinedIcon,
      action: () => window.print(),
    },
    {
      title: t("mapFullscreen"),
      Icon: FullscreenOutlinedIcon,
      action: fullscreen,
    },
    {
      title: t("sharedGeofence"),
      Icon: PolylineOutlinedIcon,
      action: () => setGeofenceActive((value) => !value),
      active: geofenceActive,
    },
    {
      title: t(
        trafficAvailable ? "sharedTraffic" : "mapTomTomTrafficUnavailable",
      ),
      Icon: TrafficOutlinedIcon,
      action: () => setTrafficVisible((value) => !value),
      active: trafficVisible,
      disabled: !trafficAvailable,
    },
    {
      title: t("mapLiveRoutes"),
      Icon: RouteOutlinedIcon,
      action: () => setRoutesVisible((value) => !value),
      active: routesVisible,
    },
    {
      title: t("mapDeviceLabels"),
      Icon: LabelOutlinedIcon,
      action: () => setLabelsVisible((value) => !value),
      active: labelsVisible,
    },
  ];

  return createPortal(
    <Paper
      className={classes.root}
      elevation={0}
      component="div"
      role="group"
      aria-label="Controles del mapa"
    >
      {items.map(({ title, Icon, action, active, disabled }) => (
        <Tooltip key={title} title={title} placement="left">
          <span>
            <IconButton
              className={`${classes.button} ${active ? classes.active : ""}`}
              aria-label={title}
              aria-pressed={typeof active === "boolean" ? active : undefined}
              onClick={(event) => {
                event.stopPropagation();
                action();
              }}
              disabled={disabled}
            >
              <Icon />
            </IconButton>
          </span>
        </Tooltip>
      ))}
    </Paper>,
    container,
  );
};

export default MapActionToolbar;
