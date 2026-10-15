import ServiceGate from "./billing/ServiceGate";
import ManagerVehicleModal from "./settings/v2/ManagerVehicleModal";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { useMediaQuery, useTheme } from "@mui/material";
import { makeStyles } from "tss-react/mui";
import BottomMenu from "./common/components/BottomMenu";
import SideNav from "./common/components/SideNav";
import SocketController from "./SocketController";
import CachingController from "./CachingController";
import { useCatch, useAsyncTask } from "./reactHelper";
import { sessionActions } from "./store";
import UpdateController from "./UpdateController";
import MotionController from "./main/MotionController";
import TermsDialog from "./common/components/TermsDialog";
import Loader from "./common/components/Loader";
import fetchOrThrow from "./common/util/fetchOrThrow";
import MirrorShareModal from "./mirror/MirrorShareModal";
import HelpWidget from "./help/HelpWidget";
import useCurrentRole from "./common/auth/useCurrentRole";

const useStyles = makeStyles()((theme) => ({
  page: {
    flexGrow: 1,
    overflow: "auto",
    [theme.breakpoints.up("md")]: { marginLeft: theme.dimensions.sideNavWidth },
  },
  menu: {
    zIndex: 4,
    "@media print": {
      display: "none",
    },
  },
}));

const App = () => {
  const { classes } = useStyles();
  const theme = useTheme();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { isAdmin, role } = useCurrentRole();

  const desktop = useMediaQuery(theme.breakpoints.up("md"));

  const newServer = useSelector((state) => state.session.server.newServer);
  const termsUrl = useSelector(
    (state) => state.session.server.attributes.termsUrl,
  );
  const user = useSelector((state) => state.session.user);

  const acceptTerms = useCatch(async () => {
    const response = await fetchOrThrow(`/api/users/${user.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...user,
        attributes: { ...user.attributes, termsAccepted: true },
      }),
    });
    dispatch(sessionActions.updateUser(await response.json()));
  });

  useAsyncTask(
    async ({ signal }) => {
      if (!user) {
        const response = await fetch("/api/session", { signal });
        if (response.ok) {
          dispatch(sessionActions.updateUser(await response.json()));
        } else {
          window.sessionStorage.setItem(
            "postLogin",
            window.location.pathname + window.location.search,
          );
          navigate(newServer ? "/register" : "/login", { replace: true });
        }
      }
      return null;
    },
    [user, dispatch, navigate, newServer],
  );

  if (user == null) {
    return <Loader />;
  }

  if (
    !isAdmin &&
    !["/", "/settings/account", "/help"].includes(pathname) &&
    !(
      user.attributes?.audit_support === true && pathname === "/settings/audit"
    ) &&
    !(
      role === "MANAGER" &&
      /^\/(?:replay|reports(?:\/|$)|commands(?:\/|$)|notifications(?:\/|$)|geofences(?:\/|$)|settings$|settings\/(?:account$|georoutes$|geofence(?:\/|$)))/.test(
        pathname,
      )
    ) &&
    !/^\/position\/\d+$/.test(pathname)
  ) {
    return <Navigate to="/" replace />;
  }
  return (
    <ServiceGate>
      {termsUrl && !user.attributes.termsAccepted && (
        <TermsDialog
          open
          onCancel={() => navigate("/login")}
          onAccept={() => acceptTerms()}
        />
      )}
      <SocketController />
      <MirrorShareModal />
      <HelpWidget />
      <ManagerVehicleModal />
      <CachingController />
      <UpdateController />
      <MotionController />
      {desktop && <SideNav />}
      <div className={classes.page}>
        <Outlet />
      </div>
      {!desktop && (
        <div className={classes.menu}>
          <BottomMenu />
        </div>
      )}
    </ServiceGate>
  );
};

export default App;
