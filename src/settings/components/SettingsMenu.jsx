import PersonOutline from "@mui/icons-material/PersonOutlined";
import PeopleOutline from "@mui/icons-material/PeopleOutlined";
import DirectionsCarOutlined from "@mui/icons-material/DirectionsCarOutlined";
import BusinessOutlined from "@mui/icons-material/BusinessOutlined";
import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import VideocamOutlined from "@mui/icons-material/VideocamOutlined";
import WhatsApp from "@mui/icons-material/WhatsApp";
import useCurrentRole from "../../common/auth/useCurrentRole";
import SectionMenu from "../../common/components/v2/SectionMenu";
export default function SettingsMenu() {
  const { isAdmin: admin, isSuperAdmin, can, role } = useCurrentRole();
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
  if (isSuperAdmin)
    items.push({
      title: "Clientes (Empresas)",
      link: "/settings/tenants",
      icon: BusinessOutlined,
    });
  if (can("billing"))
    items.push({
      title: "Cobro",
      link: "/settings/billing",
      icon: AccountBalanceWalletOutlined,
    });
  if (admin)
    items.push(
      { title: "Video", link: "/settings/video", icon: VideocamOutlined },
      { title: "WhatsApp", link: "/settings/whatsapp", icon: WhatsApp },
    );
  return <SectionMenu items={items} />;
}
