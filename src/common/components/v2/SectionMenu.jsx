import {
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
} from "@mui/material";
import { Link, useLocation } from "react-router-dom";
import { colors, radii } from "../../theme/v2/tokens";

export default function SectionMenu({ items }) {
  const { pathname } = useLocation();
  return (
    <List sx={{ px: 2, py: 0, display: "grid", gap: "4px" }}>
      {items.map(({ title, link, icon: Icon }) => (
        <ListItemButton
          key={link}
          component={Link}
          to={link}
          selected={pathname === link.split("?")[0]}
          sx={{
            px: 2,
            py: 1.5,
            borderRadius: `${radii.input}px`,
            color: colors.muted,
            "&:hover": { bgcolor: colors.background },
            "&.Mui-selected": {
              bgcolor: colors.selected,
              color: colors.primary,
              "&:hover": { bgcolor: colors.selected },
            },
          }}
        >
          <ListItemIcon
            sx={{ minWidth: 32, color: "inherit", "& svg": { fontSize: 20 } }}
          >
            <Icon />
          </ListItemIcon>
          <ListItemText
            primary={title}
            slotProps={{ primary: { fontSize: 14, fontWeight: 500 } }}
          />
        </ListItemButton>
      ))}
    </List>
  );
}
