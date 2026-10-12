import MapOutlined from "@mui/icons-material/MapOutlined";
import RouteOutlined from "@mui/icons-material/RouteOutlined";
import NotificationsNoneOutlined from "@mui/icons-material/NotificationsNoneOutlined";
import AssessmentOutlined from "@mui/icons-material/AssessmentOutlined";
import SendOutlined from "@mui/icons-material/SendOutlined";
import TuneOutlined from "@mui/icons-material/TuneOutlined";
import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import VideocamOutlined from "@mui/icons-material/VideocamOutlined";
import LogoutOutlined from "@mui/icons-material/LogoutOutlined";
import { colors } from "../theme/v2/tokens";

const icons = {
  map: MapOutlined,
  replay: RouteOutlined,
  notifications: NotificationsNoneOutlined,
  reports: AssessmentOutlined,
  commands: SendOutlined,
  settings: TuneOutlined,
  billing: AccountBalanceWalletOutlined,
  video: VideocamOutlined,
  logout: LogoutOutlined,
};

export const navigationItems = [
  { value: "map", href: "/", label: "mapTitle" },
  { value: "replay", href: "/replay", label: "reportReplay" },
  {
    value: "notifications",
    href: "/notifications",
    label: "vehicleNotificationsTitle",
  },
  { value: "reports", href: "/reports", label: "reportTitle" },
  { value: "commands", href: "/commands", label: "navigationCommands" },
  { value: "settings", href: "/settings", label: "settingsTitle" },
  { value: "billing", href: "/billing", label: "navigationBilling" },
  { value: "video", href: "/video", label: "navigationVideo" },
];

export default function NavigationIcon({ name, active = false, size = 24 }) {
  const Icon = icons[name];
  if (!Icon) return null;
  return (
    <Icon
      data-navigation-icon={name}
      aria-hidden="true"
      focusable="false"
      sx={{ fontSize: size, color: active ? colors.primary : colors.muted }}
    />
  );
}
