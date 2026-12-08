import { Box, LinearProgress, Typography } from "@mui/material";
import { passwordRules } from "./api";
export default function PasswordStrength({ value = "" }) {
  const rules = passwordRules(value),
    score = rules.filter((r) => r.valid).length;
  return (
    <Box>
      <LinearProgress
        variant="determinate"
        value={(score / 3) * 100}
        color={score === 3 ? "success" : "warning"}
        sx={{ height: 6, borderRadius: 3, mb: 1 }}
      />
      {rules.map((r) => (
        <Typography
          key={r.label}
          variant="caption"
          display="block"
          color={r.valid ? "success.main" : "text.secondary"}
        >
          {r.valid ? "✓" : "○"} {r.label}
        </Typography>
      ))}
    </Box>
  );
}
