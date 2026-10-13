import PersonOutline from "@mui/icons-material/PersonOutlined";
import PeopleOutline from "@mui/icons-material/PeopleOutlined";
import DirectionsCarOutlined from "@mui/icons-material/DirectionsCarOutlined";
import useCurrentRole from "../../common/auth/useCurrentRole";
import SectionMenu from "../../common/components/v2/SectionMenu";
export default function SettingsMenu() {
  const { isAdmin: admin, role } = useCurrentRole();
  const items = [
    { title: "Cuenta", link: "/settings/account", icon: PersonOutline },
  ];
  if (admin || role === "MANAGER")
    items.push({
      title: "Dispositivos",
      link: "/settings/devices",
      icon: DirectionsCarOutlined,
    });
  if (admin)
    items.push({
      title: "Usuarios",
      link: "/settings/users",
      icon: PeopleOutline,
    });
  return <SectionMenu items={items} />;
}
