import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, IconButton, Paper, Typography } from "@mui/material";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { makeStyles } from "tss-react/mui";
import { shadows, radii } from "../../common/theme/v2/tokens";
import { useTranslation } from "../../common/components/LocalizationProvider";
import { useAttributePreference } from "../../common/util/preferences";

const useStyles = makeStyles()((theme) => ({
  root: {
    position: "fixed",
    right: 20,
    bottom: 150,
    zIndex: 3,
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
  const [debouncedPosition, setDebouncedPosition] = useState(position);
  const latestPositionRef = useRef(position);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const configuredKey = useAttributePreference("googleKey");
  const googleMapsKey =
    import.meta.env.VITE_GOOGLE_MAPS_API_KEY || configuredKey;

  useEffect(() => {
    latestPositionRef.current = position;
  }, [position]);

  useEffect(() => {
    setDebouncedPosition(latestPositionRef.current);
    const interval = setInterval(
      () => setDebouncedPosition(latestPositionRef.current),
      5000,
    );
    return () => clearInterval(interval);
  }, [position?.deviceId]);

  const source = useMemo(() => {
    if (
      !Number.isFinite(debouncedPosition?.latitude) ||
      !Number.isFinite(debouncedPosition?.longitude) ||
      !googleMapsKey
    ) {
      return null;
    }
    const latitude = encodeURIComponent(debouncedPosition.latitude);
    const longitude = encodeURIComponent(debouncedPosition.longitude);
    const heading = Number.isFinite(debouncedPosition.course)
      ? debouncedPosition.course
      : 0;
    return `https://maps.googleapis.com/maps/api/streetview?size=640x400&location=${latitude},${longitude}&fov=80&heading=${heading}&pitch=0&return_error_code=true&key=${encodeURIComponent(googleMapsKey)}`;
  }, [debouncedPosition, googleMapsKey]);

  useEffect(() => {
    setLoading(true);
    setFailed(false);
  }, [source]);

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
          {source && loading && !failed && (
            <Typography className={classes.loading}>
              {t("streetViewLoading")}
            </Typography>
          )}
          {!source || failed ? (
            <Alert severity="warning">
              {googleMapsKey
                ? "Street View no disponible para esta ubicación. Revisa la cobertura y la autorización de Google."
                : "Configura la key de Google para mostrar Street View."}
            </Alert>
          ) : (
            <img
              key={source}
              className={classes.frame}
              alt="Street View: panorámica a nivel de calle"
              src={source}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              onLoad={() => setLoading(false)}
              onError={() => {
                setLoading(false);
                setFailed(true);
              }}
            />
          )}
        </div>
      )}
    </Paper>
  );
};

export default StreetViewMini;
