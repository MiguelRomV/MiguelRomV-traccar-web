import PropTypes from "prop-types";
import { Chip } from "@mui/material";
import { badgeTones as tones } from "../../theme/v2/tokens";
export default function Badge({ label, tone = "default", dot = false }) {
  const [color, bg] = tones[tone] || tones.default;
  return (
    <Chip
      size="small"
      label={label}
      sx={{
        color,
        bgcolor: bg,
        borderRadius: 999,
        fontSize: 12,
        ...(dot
          ? {
              "& .MuiChip-label:before": {
                content: '""',
                display: "inline-block",
                width: 6,
                height: 6,
                bgcolor: color,
                borderRadius: "50%",
                mr: 1,
              },
            }
          : {}),
      }}
    />
  );
}
Badge.propTypes = {
  label: PropTypes.string.isRequired,
  tone: PropTypes.oneOf(Object.keys(tones)),
  dot: PropTypes.bool,
};
