import PropTypes from "prop-types";
import { Box, Breadcrumbs, Typography } from "@mui/material";
export default function PageHeader({
  title,
  subtitle,
  actions,
  breadcrumbs = [],
}) {
  return (
    <Box
      sx={{
        display: "flex",
        gap: 3,
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        mb: 4,
      }}
    >
      <Box>
        {breadcrumbs.length > 0 && (
          <Breadcrumbs sx={{ mb: 1 }}>
            {breadcrumbs.map((item) => (
              <Typography key={item} variant="caption">
                {item}
              </Typography>
            ))}
          </Breadcrumbs>
        )}
        <Typography variant="h1">{title}</Typography>
        {subtitle && (
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {subtitle}
          </Typography>
        )}
      </Box>
      {actions && <Box>{actions}</Box>}
    </Box>
  );
}
PageHeader.propTypes = {
  title: PropTypes.string.isRequired,
  subtitle: PropTypes.string,
  actions: PropTypes.node,
  breadcrumbs: PropTypes.arrayOf(PropTypes.string),
};
