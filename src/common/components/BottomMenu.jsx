import { useDispatch, useSelector } from "react-redux";
import { useLocation, useNavigate } from "react-router-dom";
import { BottomNavigation, BottomNavigationAction, Paper } from "@mui/material";
import { useTranslation } from "./LocalizationProvider";
import { logout } from "./SideNav";
import NavigationIcon, { navigationItems } from "./navigationIcons";
import { colors } from "../theme/v2/tokens";

const BottomMenu = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const t = useTranslation();
  const user = useSelector((state) => state.session.user);
  const current = navigationItems.find((item) =>
    item.href === "/"
      ? location.pathname === "/"
      : location.pathname.startsWith(item.href),
  )?.value;
  return (
    <Paper square elevation={3}>
      <BottomNavigation
        value={current || false}
        aria-label={t("sharedMenu")}
        showLabels
        sx={{
          bgcolor: "#0A192F",
          overflowX: "auto",
          justifyContent: "flex-start",
          "& .MuiBottomNavigationAction-root": {
            color: "#CBD5E1",
            minHeight: 56,
            minWidth: 72,
            flex: "0 0 72px",
          },
          "& .MuiBottomNavigationAction-root.Mui-selected": {
            color: "#FFFFFF",
            bgcolor: colors.primary,
          },
          "& .MuiBottomNavigationAction-root:hover": {
            bgcolor: "#1F3A5F",
          },
          "& svg[data-navigation-icon]": { color: "inherit" },
          "& .MuiBottomNavigationAction-label, & .MuiBottomNavigationAction-label.Mui-selected":
            {
              fontSize: 10.5,
              lineHeight: 1.1,
            },
        }}
      >
        {navigationItems
          .filter(
            (item) =>
              !["billing", "video"].includes(item.value) || user.administrator,
          )
          .map((item) => {
            return (
              <BottomNavigationAction
                key={item.value}
                value={item.value}
                label={t(item.label)}
                aria-current={current === item.value ? "page" : undefined}
                icon={
                  <NavigationIcon
                    name={item.value}
                    active={current === item.value}
                  />
                }
                onClick={() => navigate(item.href)}
              />
            );
          })}
        <BottomNavigationAction
          value="logout"
          label={t("loginLogout")}
          icon={<NavigationIcon name="logout" />}
          onClick={() => logout(user, dispatch, navigate)}
        />
      </BottomNavigation>
    </Paper>
  );
};

export default BottomMenu;
