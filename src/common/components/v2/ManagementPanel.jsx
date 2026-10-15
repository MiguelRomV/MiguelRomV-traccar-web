import { Box, Divider, Paper, Toolbar, Typography } from "@mui/material";

// Match GeofencesPage: theme typography, square Paper, Toolbar and Divider.
// Scope these rules to management content; map controls and navigation are separate.
export function ManagementHeader({ title, actions }) {
  return (
    <>
      <Toolbar
        disableGutters
        sx={{ px: { xs: 2, sm: 3 }, gap: 2, flexWrap: "wrap" }}
      >
        <Typography component="h1" variant="h6" sx={{ flexGrow: 1 }}>
          {title}
        </Typography>
        {actions && <Box>{actions}</Box>}
      </Toolbar>
      <Divider sx={{ mb: 2 }} />
    </>
  );
}
export default function ManagementPanel({ children, sx }) {
  return (
    <Paper
      square
      elevation={0}
      sx={{
        minWidth: 0,
        pb: 2,
        "& > :not(.MuiToolbar-root):not(.MuiDivider-root)": {
          mx: { xs: 2, sm: 3 },
        },
        "& .MuiPaper-root": { borderRadius: 0, boxShadow: "none" },
        "& .MuiTableCell-root": {
          fontFamily: "inherit",
          fontSize: "0.875rem",
          px: 2,
          py: 1.5,
          borderColor: "divider",
        },
        "& .MuiTableHead-root .MuiTableCell-root": {
          fontWeight: 500,
          bgcolor: "background.paper",
        },
        "& .MuiButton-root": {
          textTransform: "none",
          fontFamily: "inherit",
          minHeight: 44,
        },
        "& .MuiIconButton-root": { minWidth: 44, minHeight: 44 },
        "& .MuiSvgIcon-root": { fontSize: 24 },
        ...sx,
      }}
    >
      {children}
    </Paper>
  );
}
