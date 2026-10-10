import NotificationsActiveIcon from "@mui/icons-material/NotificationsActiveOutlined";
import PlaceIcon from "@mui/icons-material/PlaceOutlined";
import RouteIcon from "@mui/icons-material/Route";
import { useLocation } from "react-router-dom";
import { useTranslation } from "../../common/components/LocalizationProvider";
import SectionMenu from "../../common/components/v2/SectionMenu";

export default function ReportsMenu() {
  const t = useTranslation(),
    location = useLocation();
  const items = [
    ["events", "reportEvents", NotificationsActiveIcon],
    ["geofences", "sharedGeofences", PlaceIcon],
    ["trips", "reportTrips", RouteIcon],
  ];
  const link = (name) => {
    const source = new URLSearchParams(location.search),
      params = new URLSearchParams();
    for (const key of ["deviceId", "groupId"])
      for (const value of source.getAll(key)) params.append(key, value);
    return "/reports/" + name + (params.size ? "?" + params : "");
  };
  return (
    <SectionMenu
      items={items.map(([name, label, Icon]) => ({
        title: t(label),
        link: link(name),
        icon: Icon,
      }))}
    />
  );
}
