import { useDispatch, useSelector } from "react-redux";
import { useLocation, useNavigate } from "react-router-dom";
import { Badge, IconButton, Tooltip, Typography } from "@mui/material";
import { makeStyles } from "tss-react/mui";
import { sessionActions } from "../../store";
import { nativePostMessage } from "./NativeInterface";
import { useTranslation } from "./LocalizationProvider";
import logo from "../../resources/images/logo-vigilateh.png";
import NavigationIcon, { visibleNavigationItems } from "./navigationIcons";
import useCurrentRole from "../auth/useCurrentRole";
import { colors, shadows } from "../theme/v2/tokens";

export const logout = async (user, dispatch, navigate) => {
  for (const key of Object.keys(sessionStorage))
    if (key.startsWith("mobileDevicePromptShownAt:"))
      sessionStorage.removeItem(key);
  const notificationToken = window.localStorage.getItem("notificationToken");
  if (notificationToken && !user.readonly) {
    window.localStorage.removeItem("notificationToken");
    const tokens = user.attributes.notificationTokens?.split(",") || [];
    if (tokens.includes(notificationToken)) {
      const updatedUser = {
        ...user,
        attributes: {
          ...user.attributes,
          notificationTokens:
            tokens.length > 1
              ? tokens.filter((it) => it !== notificationToken).join(",")
              : undefined,
        },
      };
      await fetch(`/api/users/${user.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updatedUser),
      });
    }
  }
  // Complete native stop/unregister before invalidating the shared session.
  await window.VigilaTehBridge?.onLogout?.()?.catch?.(() => {});
  await fetch("/api/session", { method: "DELETE" });
  nativePostMessage("logout");
  navigate("/login");
  dispatch(sessionActions.updateUser(null));
};

const useStyles = makeStyles()((theme) => ({
  root: {
    position: "fixed",
    inset: "0 auto 0 0",
    zIndex: 10,
    width: theme.dimensions.sideNavWidth,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    backgroundColor: "#0A192F",
    color: "#FFFFFF",
    boxShadow: shadows.md,
  },
  logoWrap: {
    width: "100%",
    height: 66,
    display: "grid",
    placeItems: "center",
    borderBottom: "1px solid rgba(255,255,255,0.15)",
  },
  logo: { width: 42, height: 42, objectFit: "contain" },
  items: {
    width: "100%",
    flex: 1,
    minHeight: 0,
    overflowY: "auto",
    paddingTop: theme.spacing(0.5),
  },
  item: {
    width: "100%",
    minHeight: 62,
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    gap: 2,
    borderRadius: 0,
    color: "#CBD5E1",
    "& svg[data-navigation-icon]": { color: "inherit" },
    "&:hover": { color: "#FFFFFF", backgroundColor: "#1F3A5F" },
  },
  active: { color: "#FFFFFF", backgroundColor: colors.primary },
  label: { fontSize: 9.5, lineHeight: 1.1 },
  logout: { borderTop: "1px solid rgba(255,255,255,0.15)" },
}));

const SideNav = () => {
  const { classes } = useStyles();
  const t = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const user = useSelector((state) => state.session.user);
  const socket = useSelector((state) => state.session.socket);
  const { role } = useCurrentRole();
  const selected = (item) =>
    item.href === "/"
      ? location.pathname === "/"
      : location.pathname.startsWith(item.href);

  return (
    <nav className={classes.root} aria-label={t("sharedMenu")}>
      <div className={classes.logoWrap}>
        <img className={classes.logo} src={logo} alt="VigilaTeh" />
      </div>
      <div className={classes.items}>
        {visibleNavigationItems(role).map((item) => {
          return (
            <Tooltip
              key={item.value}
              title={item.title || t(item.label)}
              placement="right"
            >
              <IconButton
                className={`${classes.item} ${selected(item) ? classes.active : ""}`}
                aria-current={selected(item) ? "page" : undefined}
                onClick={() => navigate(item.href)}
              >
                {item.value === "map" ? (
                  <Badge
                    color="error"
                    variant="dot"
                    invisible={socket !== false}
                  >
                    <NavigationIcon
                      name={item.value}
                      active={selected(item)}
                      size={20}
                    />
                  </Badge>
                ) : (
                  <NavigationIcon
                    name={item.value}
                    active={selected(item)}
                    size={20}
                  />
                )}
                <Typography component="span" className={classes.label}>
                  {item.title || t(item.label)}
                </Typography>
              </IconButton>
            </Tooltip>
          );
        })}
      </div>
      <Tooltip title={t("loginLogout")} placement="right">
        <IconButton
          className={`${classes.item} ${classes.logout}`}
          onClick={() => logout(user, dispatch, navigate)}
        >
          <NavigationIcon name="logout" size={20} />
          <Typography component="span" className={classes.label}>
            {t("loginLogout")}
          </Typography>
        </IconButton>
      </Tooltip>
    </nav>
  );
};

export default SideNav;
