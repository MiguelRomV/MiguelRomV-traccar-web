import PropTypes from "prop-types";
import { Box, Typography } from "@mui/material";
export default function SectionTitle({ title, action }) {
  return (
    <Box
      sx={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        mb: 2,
        gap: 2,
      }}
    >
      <Typography variant="h3">{title}</Typography>
      {action}
    </Box>
  );
}
SectionTitle.propTypes = {
  title: PropTypes.string.isRequired,
  action: PropTypes.node,
};
