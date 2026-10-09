import { List } from "@mui/material";
import PersonOutline from "@mui/icons-material/PersonOutlined";
import PeopleOutline from "@mui/icons-material/PeopleOutlined";
import DirectionsCarOutlined from "@mui/icons-material/DirectionsCarOutlined";
import { useLocation } from "react-router-dom";
import { useSelector } from "react-redux";
import MenuItem from "../../common/components/MenuItem";
export default function SettingsMenu() {
  const { pathname } = useLocation(),
    admin = useSelector((s) => s.session.user.administrator);
  return (
    <List sx={{ p: 2 }}>
      <MenuItem
        title="Cuenta"
        link="/settings/account"
        icon={<PersonOutline />}
        selected={pathname === "/settings/account"}
      />
      {admin && (
        <MenuItem
          title="Dispositivos"
          link="/settings/devices"
          icon={<DirectionsCarOutlined />}
          selected={pathname === "/settings/devices"}
        />
      )}
      {admin && (
        <MenuItem
          title="Usuarios"
          link="/settings/users"
          icon={<PeopleOutline />}
          selected={pathname === "/settings/users"}
        />
      )}
    </List>
  );
}
