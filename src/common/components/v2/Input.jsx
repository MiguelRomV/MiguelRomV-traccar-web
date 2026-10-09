import PropTypes from "prop-types";
import { TextField, InputAdornment } from "@mui/material";
export default function Input({ hint, icon, error, sx, ...props }) {
  return (
    <TextField
      fullWidth
      {...props}
      error={Boolean(error)}
      helperText={error || hint}
      slotProps={{
        input: icon
          ? {
              startAdornment: (
                <InputAdornment position="start">{icon}</InputAdornment>
              ),
            }
          : undefined,
      }}
      sx={{
        "@keyframes inputShake": {
          "25%": { transform: "translateX(-2px)" },
          "75%": { transform: "translateX(2px)" },
        },
        ...(error ? { animation: "inputShake 150ms ease-out" } : {}),
        ...sx,
      }}
    />
  );
}
Input.propTypes = {
  hint: PropTypes.string,
  icon: PropTypes.node,
  error: PropTypes.oneOfType([PropTypes.string, PropTypes.bool]),
  sx: PropTypes.object,
};
