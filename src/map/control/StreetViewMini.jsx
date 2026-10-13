import { useEffect, useRef, useState } from "react";
import { Alert, IconButton, Paper, Typography } from "@mui/material";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { makeStyles } from "tss-react/mui";
import { shadows, radii } from "../../common/theme/v2/tokens";
import { useTranslation } from "../../common/components/LocalizationProvider";
import { fetchStreetImage } from "./mapillary";

const useStyles = makeStyles()((theme) => ({
  root: {
    position: "fixed",
    right: 20,
    bottom: 150,
    zIndex: 7,
    width: 320,
    maxWidth: "calc(100vw - 32px)",
    overflow: "hidden",
    borderRadius: radii.card,
    boxShadow: shadows.md,
    pointerEvents: "auto",
    "@media (max-width: 767px)": {
      right: 16,
    },
  },
  header: {
    minHeight: 44,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    paddingLeft: theme.spacing(1.5),
    backgroundColor: theme.palette.background.paper,
  },
  frame: {
    display: "block",
    width: "100%",
    height: 180,
    objectFit: "contain",
    border: 0,
  },
  content: {
    position: "relative",
    minHeight: 180,
  },
  loading: {
    position: "absolute",
    inset: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.8)",
    zIndex: 1,
  },
}));

const StreetViewMini = ({ position }) => {
  const { classes } = useStyles();
  const t = useTranslation();
  const [expanded, setExpanded] = useState(true);
  const latestPositionRef = useRef(position);
  const cacheRef = useRef(null);
  const [result, setResult] = useState({ status: "loading" });
  const [loading, setLoading] = useState(true);
  const token = import.meta.env.VITE_MAPILLARY_TOKEN;

  useEffect(() => {
    latestPositionRef.current = position;
  }, [position]);

  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    const refresh = async () => {
      if (busy) return;
      busy = true;
      const current = latestPositionRef.current;
      setLoading(true);
      const next = await fetchStreetImage(current, token, controller.signal);
      busy = false;
      if (controller.signal.aborted) return;
      if (next.status === "ok") {
        cacheRef.current = { deviceId: current.deviceId, image: next.image };
      }
      const cached =
        cacheRef.current?.deviceId === current.deviceId
          ? cacheRef.current.image
          : null;
      setResult(
        next.status === "rate" && cached
          ? { status: "cached", image: cached }
          : next,
      );
      setLoading(false);
    };
    setResult({ status: "loading" });
    refresh();
    const interval = setInterval(refresh, 30000);
    return () => {
      clearInterval(interval);
      controller.abort();
    };
  }, [position?.deviceId, token]);

  const message = {
    auth: "Token Mapillary inválido o expirado",
    offline: "Sin conexión con Mapillary",
    empty: "Sin imágenes de calle en esta ubicación",
    rate: "Límite de Mapillary alcanzado. Espera la próxima actualización.",
    cached:
      "Límite de Mapillary alcanzado. Se muestra la última imagen disponible.",
  }[result.status];

  if (!position) {
    return null;
  }

  return (
    <Paper className={classes.root} elevation={4}>
      <div className={classes.header}>
        <Typography variant="caption" fontWeight={600}>
          Street View
        </Typography>
        <IconButton
          sx={{ minWidth: 44, minHeight: 44 }}
          aria-label={
            expanded ? "Contraer Street View" : "Expandir Street View"
          }
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? (
            <ExpandMoreIcon fontSize="small" />
          ) : (
            <ExpandLessIcon fontSize="small" />
          )}
        </IconButton>
      </div>
      {expanded && (
        <div className={classes.content}>
          {loading && (
            <Typography className={classes.loading}>
              {t("streetViewLoading")}
            </Typography>
          )}
          {message && <Alert severity="warning">{message}</Alert>}
          {result.image && (
            <>
              <img
                className={classes.frame}
                alt="Mapillary: imagen a nivel de calle"
                src={result.image.thumb_1024_url}
                referrerPolicy="no-referrer"
                onError={() => setResult({ status: "offline" })}
              />
              <Typography
                variant="caption"
                component="a"
                href={`https://www.mapillary.com/app/?pKey=${result.image.id}&focus=photo`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Imagen de Mapillary
              </Typography>
            </>
          )}
        </div>
      )}
    </Paper>
  );
};

export default StreetViewMini;
