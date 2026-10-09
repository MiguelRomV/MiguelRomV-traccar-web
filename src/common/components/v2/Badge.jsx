import PropTypes from "prop-types";
import { Chip } from "@mui/material";
const tones = {
  default: ["#64748B", "#F1F5F9"],
  neutral: ["#64748B", "#F1F5F9"],
  success: ["#15803D", "#DCFCE7"],
  warning: ["#92400E", "#FEF3C7"],
  error: ["#B91C1C", "#FEE2E2"],
  info: ["#1E88FF", "#EAF4FF"],
};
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
