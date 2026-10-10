import PersonOutline from "@mui/icons-material/PersonOutlined";
import PeopleOutline from "@mui/icons-material/PeopleOutlined";
import DirectionsCarOutlined from "@mui/icons-material/DirectionsCarOutlined";
import { useSelector } from "react-redux";
import SectionMenu from "../../common/components/v2/SectionMenu";
export default function SettingsMenu() {
  const admin = useSelector((s) => s.session.user.administrator);
  const items = [
    { title: "Cuenta", link: "/settings/account", icon: PersonOutline },
  ];
  if (admin)
    items.push(
      {
        title: "Dispositivos",
        link: "/settings/devices",
        icon: DirectionsCarOutlined,
      },
      { title: "Usuarios", link: "/settings/users", icon: PeopleOutline },
    );
  return <SectionMenu items={items} />;
}
