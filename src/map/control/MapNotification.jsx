import { useEffect, useRef } from "react";
import { useTheme } from "@mui/material";
import { makeStyles } from "tss-react/mui";
import { mapControlButtonStyles } from "./MapControlStyles";
import { createRoot } from "react-dom/client";
import NotificationsIcon from "@mui/icons-material/NotificationsNoneOutlined";
import { map } from "../core/MapView";
import { useTranslation } from "../../common/components/LocalizationProvider";

const useStyles = makeStyles()((theme) => ({
  button: {
    ...mapControlButtonStyles,
    "&&": {
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      color: "inherit",
    },
    "&&&.active": {
      color: theme.palette.error.main,
    },
  },
}));

const MapNotification = ({ enabled, onClick }) => {
  const theme = useTheme();
  const t = useTranslation();
  const { classes } = useStyles();

  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;

  const buttonRef = useRef(null);

  useEffect(() => {
    let container;
    let root;
    const control = {
      onAdd: () => {
        container = document.createElement("div");
        container.className = "maplibregl-ctrl maplibregl-ctrl-group";
        const button = document.createElement("button");
        button.type = "button";
        button.title = t("sharedNotifications");
        button.setAttribute("aria-label", t("sharedNotifications"));
        button.className = `maplibregl-ctrl-icon ${classes.button}`;
        button.onclick = () => onClickRef.current();
        container.appendChild(button);
        root = createRoot(button);
        root.render(<NotificationsIcon fontSize="small" />);
        buttonRef.current = button;
        return container;
      },
      onRemove: () => {
        queueMicrotask(() => root.unmount());
        container.remove();
      },
    };
    map.addControl(
      control,
      theme.direction === "rtl" ? "top-left" : "top-right",
    );
    return () => map.removeControl(control);
  }, [theme.direction, classes.button, t]);

  useEffect(() => {
    buttonRef.current?.classList.toggle("active", enabled);
    buttonRef.current?.setAttribute("aria-pressed", String(Boolean(enabled)));
  }, [enabled]);

  return null;
};

export default MapNotification;
