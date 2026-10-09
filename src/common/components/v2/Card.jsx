import PropTypes from "prop-types";
import { Paper } from "@mui/material";
import { shadows } from "../../theme/v2/tokens";
export default function Card({
  children,
  variant = "default",
  padding = 3,
  sx,
  ...props
}) {
  return (
    <Paper
      {...props}
      elevation={0}
      sx={{
        p: padding,
        borderRadius: "12px",
        border: "1px solid",
        borderColor: "divider",
        boxShadow:
          variant === "outlined"
            ? "none"
            : variant === "elevated"
              ? shadows.lg
              : shadows.md,
        ...sx,
      }}
    >
      {children}
    </Paper>
  );
}
Card.propTypes = {
  children: PropTypes.node,
  variant: PropTypes.oneOf(["default", "elevated", "outlined"]),
  padding: PropTypes.number,
  sx: PropTypes.object,
};
