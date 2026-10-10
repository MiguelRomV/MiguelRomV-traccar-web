import { colors } from "../../theme/v2/tokens";
import PropTypes from "prop-types";
import { Box, Typography, Button } from "@mui/material";
export default function EmptyState({
  title = "Sin resultados",
  subtitle = "Prueba con otros filtros.",
  action,
  onAction,
}) {
  return (
    <Box
      sx={{
        p: 5,
        textAlign: "center",
        display: "grid",
        justifyItems: "center",
        gap: 1.5,
      }}
    >
      <svg width="120" height="96" viewBox="0 0 120 96" aria-hidden="true">
        <circle cx="60" cy="48" r="44" fill={colors.emptyBackground} />
        <rect
          x="27"
          y="30"
          width="66"
          height="46"
          rx="9"
          fill={colors.surface}
          stroke={colors.primary}
          strokeWidth="1.5"
        />
        <path
          d="M27 42h66M42 57h36M42 64h22"
          stroke={colors.primary}
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <circle cx="83" cy="26" r="12" fill={colors.emptyAccent} />
        <path d="m80 21 7 5-7 5z" fill={colors.primary} />
      </svg>
      <Typography variant="h3">{title}</Typography>
      <Typography color="text.secondary" sx={{ maxWidth: 360 }}>
        {subtitle}
      </Typography>
      {action && (
        <Button variant="outlined" onClick={onAction}>
          {action}
        </Button>
      )}
    </Box>
  );
}
EmptyState.propTypes = {
  title: PropTypes.string,
  subtitle: PropTypes.string,
  action: PropTypes.string,
  onAction: PropTypes.func,
};
