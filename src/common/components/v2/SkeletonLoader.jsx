import PropTypes from "prop-types";
import { Skeleton, Box } from "@mui/material";
export default function SkeletonLoader({ rows = 3 }) {
  return (
    <Box sx={{ display: "grid", gap: 2 }}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} variant="rounded" height={64} />
      ))}
    </Box>
  );
}
SkeletonLoader.propTypes = { rows: PropTypes.number };
