import PersonOutline from "@mui/icons-material/PersonOutlined";
import RouteOutlined from "@mui/icons-material/RouteOutlined";
import PeopleOutline from "@mui/icons-material/PeopleOutlined";
import DirectionsCarOutlined from "@mui/icons-material/DirectionsCarOutlined";
import BusinessOutlined from "@mui/icons-material/BusinessOutlined";
import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import HistoryOutlined from "@mui/icons-material/HistoryOutlined";
import WhatsApp from "@mui/icons-material/WhatsApp";
import PhoneInTalkOutlined from "@mui/icons-material/PhoneInTalkOutlined";
import HelpOutline from "@mui/icons-material/HelpOutlineOutlined";
import useCurrentRole from "../../common/auth/useCurrentRole";
import SectionMenu from "../../common/components/v2/SectionMenu";
import { useSelector } from "react-redux";
export default function SettingsMenu() {
  const { isAdmin, isSuperAdmin, role, can } = useCurrentRole();
  const support = useSelector(
    (s) => s.session.user?.attributes?.audit_support === true,
  );
  const items = [
    { title: "Mi Cuenta", link: "/settings/account", icon: PersonOutline },
  ];
  if (isSuperAdmin)
    items.push(
      { title: "Empresas", link: "/settings/tenants", icon: BusinessOutlined },
      {
        title: "Usuarios Globales",
        link: "/settings/global-users",
        icon: PeopleOutline,
      },
      {
        title: "Dispositivos Globales",
        link: "/settings/devices",
        icon: DirectionsCarOutlined,
      },
      {
        title: "Cobros",
        link: "/settings/company-billing",
        icon: AccountBalanceWalletOutlined,
      },
      { title: "WhatsApp", link: "/settings/whatsapp", icon: WhatsApp },
      {
        title: "Llamadas emisor",
        link: "/settings/emergency-calls",
        icon: PhoneInTalkOutlined,
      },
      { title: "Auditoría", link: "/settings/audit", icon: HistoryOutlined },
      { title: "Ayuda", link: "/settings/help", icon: HelpOutline },
    );
  else if (isAdmin) {
    items.push(
      {
        title: "Mi Empresa",
        link: "/settings/company",
        icon: BusinessOutlined,
      },
      { title: "Clientes", link: "/settings/users", icon: PeopleOutline },
      {
        title: "Dispositivos",
        link: "/settings/devices",
        icon: DirectionsCarOutlined,
      },
    );
    items.push({
      title: "Llamadas emisor",
      link: "/settings/emergency-calls",
      icon: PhoneInTalkOutlined,
    });
    if (can("billing"))
      items.push({
        title: "Cobros",
        link: "/settings/billing",
        icon: AccountBalanceWalletOutlined,
      });
    items.push({
      title: "Auditoría",
      link: "/settings/audit",
      icon: HistoryOutlined,
    });
  } else if (role === "MANAGER")
    items.push({ title: "Geocercas", link: "/geofences", icon: RouteOutlined });
  if (support && !isAdmin)
    items.push({
      title: "Auditoría",
      link: "/settings/audit",
      icon: HistoryOutlined,
    });
  if (isAdmin || role === "MANAGER")
    items.push({
      title: "Georutas",
      link: "/settings/georoutes",
      icon: RouteOutlined,
    });
  return <SectionMenu items={items} />;
}
