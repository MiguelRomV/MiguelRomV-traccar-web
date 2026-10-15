import { useState } from "react";
import { Box, Drawer, IconButton, Typography } from "@mui/material";
import MenuOutlined from "@mui/icons-material/MenuOutlined";
import { colors } from "../../theme/v2/tokens";

export default function SectionLayout({
  title,
  menu,
  children,
  compactNavigation = false,
}) {
  const [open, setOpen] = useState(false);
  const navigation = (
    <>
      <Typography component="h2" variant="h2" sx={{ px: 2, pt: 4, pb: 3 }}>
        {title}
      </Typography>
      {menu}
    </>
  );
  return (
    <Box
      sx={{
        height: "100%",
        display: "flex",
        minWidth: 0,
        bgcolor: colors.background,
        flexDirection: { xs: "column", md: "row" },
      }}
    >
      <Box
        component="aside"
        aria-label={title}
        sx={{
          width: 240,
          flexShrink: 0,
          bgcolor: colors.surface,
          borderRight: `1px solid ${colors.border}`,
          overflowY: "auto",
          display: { xs: "none", md: compactNavigation ? "none" : "block" },
          "@media print": { display: "none" },
        }}
      >
        {navigation}
      </Box>
      <Box
        sx={{
          display: { xs: "flex", md: "none" },
          alignItems: "center",
          p: 1,
          bgcolor: colors.surface,
        }}
      >
        <IconButton
          aria-label={`Abrir menú de ${title}`}
          onClick={() => setOpen(true)}
        >
          <MenuOutlined />
        </IconButton>
        <Typography fontWeight={600}>{title}</Typography>
      </Box>
      <Drawer
        anchor="bottom"
        open={open}
        onClose={() => setOpen(false)}
        slotProps={{
          paper: {
            sx: {
              width: "100%",
              maxHeight: "85dvh",
              borderRadius: "20px 20px 0 0",
              pb: "max(20px, env(safe-area-inset-bottom))",
            },
          },
        }}
      >
        <Box onClick={() => setOpen(false)}>{navigation}</Box>
      </Drawer>
      <Box
        component="main"
        sx={{ flex: 1, minWidth: 0, minHeight: 0, overflowY: "auto" }}
      >
        {children}
      </Box>
    </Box>
  );
}
