import ServiceGate from "./billing/ServiceGate";
const AccountPage = lazy(() => import("./settings/v2/AccountPage"));
const GeoroutesPage = lazy(() => import("./settings/v2/GeoroutesPage"));
const GeofenceEditPage = lazy(() => import("./settings/v2/GeofencePage"));
const AdminUsersPage = lazy(() => import("./settings/v2/UsersPage"));
const AppearanceDevicesPage = lazy(() => import("./settings/v2/DevicesPage"));
import { lazy, Suspense } from "react";
import {
  Navigate,
  Route,
  Routes,
  useSearchParams,
  useLocation,
} from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import MainPage from "./main/MainPage";
import App from "./App";
import Loader from "./common/components/Loader";
import { useAsyncTask } from "./reactHelper";
import { devicesActions } from "./store";
import { generateLoginToken } from "./common/components/NativeInterface";
import { useLocalization } from "./common/components/LocalizationProvider";
import fetchOrThrow from "./common/util/fetchOrThrow";
import useCurrentRole from "./common/auth/useCurrentRole";
import SettingsMenu from "./settings/components/SettingsMenu";
import SectionLayout from "./common/components/v2/SectionLayout";
import { ADMIN, MANAGER, SUPER_ADMIN, VIEWER } from "./common/auth/roles";

const PositionPage = lazy(() => import("./other/PositionPage"));
const ForcedPasswordPage = lazy(() => import("./other/ForcedPasswordPage"));
const SettingsPage = lazy(() => import("./settings/v2/SettingsPage"));
const TenantsPage = lazy(() => import("./super/TenantsPage"));
const NetworkPage = lazy(() => import("./other/NetworkPage"));
const EventReportPage = lazy(() => import("./reports/EventReportPage"));
const GeofenceReportPage = lazy(() => import("./reports/GeofenceReportPage"));
const ReplayPage = lazy(() => import("./other/ReplayPage"));
const TripReportPage = lazy(() => import("./reports/TripReportPage"));
const LoginPage = lazy(() => import("./login/LoginPage"));
const RegisterPage = lazy(() => import("./login/RegisterPage"));
const ResetPasswordPage = lazy(() => import("./login/ResetPasswordPage"));
const GeofencesPage = lazy(() => import("./other/GeofencesPage"));
const EventPage = lazy(() => import("./other/EventPage"));
const ChangeServerPage = lazy(() => import("./login/ChangeServerPage"));
const EmulatorPage = lazy(() => import("./other/EmulatorPage"));
const StreamPage = lazy(() => import("./other/StreamPage"));
const NavigationCommandsPage = lazy(() => import("./pages/CommandsPage"));
const BillingPage = lazy(() => import("./billing/BillingPage"));
const ServicesPage = lazy(() => import("./services/ServicesPage"));
const DeliveriesPage = lazy(() => import("./deliveries/DeliveriesPage"));
const ExpensesPage = lazy(() => import("./expenses/ExpensesPage"));
const PhotosPage = lazy(() => import("./photos/PhotosPage"));
const VideoPage = lazy(() => import("./video/VideoPage"));
const TenantWhatsappSettings = lazy(
  () => import("./settings/v2/TenantWhatsappCard"),
);
const EmergencyCallBridges = lazy(
  () => import("./settings/v2/EmergencyCallBridges"),
);
const ChatPage = lazy(() => import("./chat/ChatPage"));
const HelpPage = lazy(() => import("./help/HelpPage"));
const HelpEditor = lazy(() => import("./super/HelpEditor"));
const MirrorViewPage = lazy(() => import("./mirror/MirrorViewPage"));
const VehicleNotificationsPage = lazy(
  () => import("./notifications/NotificationsPage"),
);
const WhatsAppConfig = lazy(() => import("./notifications/WhatsAppConfig"));

const RoleRoute = ({ roles, children }) => {
  const { role } = useCurrentRole();
  return roles.includes(role) ||
    (role === SUPER_ADMIN && roles.includes(ADMIN)) ? (
    children
  ) : (
    <Navigate to="/" replace />
  );
};

const AdminRoute = ({ children }) => {
  const { isAdmin } = useCurrentRole();
  return isAdmin ? children : <Navigate to="/" replace />;
};
const AuditRoute = ({ children }) => {
  const { isAdmin } = useCurrentRole();
  const support = useSelector(
    (s) => s.session.user?.attributes?.audit_support === true,
  );
  return isAdmin || support ? children : <Navigate to="/" replace />;
};
const LegacyVideoRedirect = () => {
  const location = useLocation();
  return (
    <Navigate to={`/settings${location.pathname}${location.search}`} replace />
  );
};
const Navigation = () => {
  const dispatch = useDispatch();
  const user = useSelector((state) => state.session.user);
  const { setLocalLanguage } = useLocalization();

  const [searchParams, setSearchParams] = useSearchParams();

  const hasQueryParams = ["locale", "token", "uniqueId", "openid"].some((key) =>
    searchParams.has(key),
  );

  useAsyncTask(
    async ({ signal }) => {
      if (!hasQueryParams) {
        return;
      }

      const newParams = new URLSearchParams(searchParams);

      if (searchParams.has("locale")) {
        setLocalLanguage(searchParams.get("locale"));
        newParams.delete("locale");
      }

      if (searchParams.has("token")) {
        const token = searchParams.get("token");
        await fetch(`/api/session?token=${encodeURIComponent(token)}`, {
          signal,
        });
        newParams.delete("token");
      }

      if (searchParams.has("uniqueId")) {
        const response = await fetchOrThrow(
          `/api/devices?uniqueId=${searchParams.get("uniqueId")}`,
          { signal },
        );
        const items = await response.json();
        if (items.length > 0) {
          dispatch(devicesActions.selectId(items[0].id));
        }
        newParams.delete("uniqueId");
      }

      if (searchParams.has("openid")) {
        if (searchParams.get("openid") === "success") {
          generateLoginToken();
        }
        newParams.delete("openid");
      }

      setSearchParams(newParams, { replace: true });
    },
    [hasQueryParams, searchParams, setSearchParams, dispatch, setLocalLanguage],
  );

  if (hasQueryParams) {
    return <Loader />;
  }
  if (user?.attributes?.force_password_change === true) {
    return (
      <Suspense fallback={<Loader />}>
        <ServiceGate>
          <ForcedPasswordPage />
        </ServiceGate>
      </Suspense>
    );
  }
  return (
    <Suspense fallback={<Loader />}>
      <Routes>
        <Route path="/mirror/:token" element={<MirrorViewPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/change-server" element={<ChangeServerPage />} />
        <Route path="/" element={<App />}>
          <Route index element={<MainPage />} />

          <Route
            path="super/tenants"
            element={
              <RoleRoute roles={[SUPER_ADMIN]}>
                <Navigate to="/settings/tenants" replace />
              </RoleRoute>
            }
          />
          <Route path="dashboard" element={<Navigate to="/" replace />} />
          <Route path="crm/*" element={<Navigate to="/" replace />} />
          <Route
            path="services"
            element={
              <RoleRoute roles={[ADMIN, MANAGER]}>
                <ServicesPage />
              </RoleRoute>
            }
          />
          <Route
            path="deliveries"
            element={
              <RoleRoute roles={[ADMIN, MANAGER]}>
                <DeliveriesPage />
              </RoleRoute>
            }
          />
          <Route
            path="expenses"
            element={
              <RoleRoute roles={[ADMIN, MANAGER]}>
                <ExpensesPage />
              </RoleRoute>
            }
          />
          <Route
            path="photos"
            element={
              <RoleRoute roles={[ADMIN, MANAGER]}>
                <PhotosPage />
              </RoleRoute>
            }
          />
          <Route
            path="video/*"
            element={
              <AdminRoute>
                <LegacyVideoRedirect />
              </AdminRoute>
            }
          />
          <Route
            path="chat"
            element={
              <RoleRoute roles={[ADMIN, MANAGER]}>
                <ChatPage />
              </RoleRoute>
            }
          />
          <Route
            path="help"
            element={
              <RoleRoute roles={[ADMIN, MANAGER, VIEWER]}>
                <HelpPage />
              </RoleRoute>
            }
          />

          <Route path="position/:id" element={<PositionPage />} />
          <Route path="network/:positionId" element={<NetworkPage />} />
          <Route path="event/:id" element={<EventPage />} />
          <Route path="replay" element={<ReplayPage />} />
          <Route path="geofences" element={<GeofencesPage />} />
          <Route path="emulator" element={<EmulatorPage />} />
          <Route path="stream" element={<StreamPage />} />
          <Route path="commands" element={<NavigationCommandsPage />} />
          <Route
            path="billing"
            element={
              <AdminRoute>
                <Navigate to="/settings/billing" replace />
              </AdminRoute>
            }
          />
          <Route path="language" element={<Navigate to="/" replace />} />
          <Route path="notifications" element={<VehicleNotificationsPage />} />
          <Route path="notifications/whatsapp" element={<WhatsAppConfig />} />

          <Route path="settings">
            <Route
              path="georoutes"
              element={
                <RoleRoute roles={[ADMIN, MANAGER]}>
                  <GeoroutesPage />
                </RoleRoute>
              }
            />
            <Route
              path="geofence/:id?"
              element={
                <RoleRoute roles={[ADMIN, MANAGER]}>
                  <GeofenceEditPage />
                </RoleRoute>
              }
            />
            <Route
              path="global-devices"
              element={
                <RoleRoute roles={[SUPER_ADMIN]}>
                  <AppearanceDevicesPage />
                </RoleRoute>
              }
            />
            <Route
              path="companies"
              element={<Navigate to="/settings/tenants" replace />}
            />
            <Route
              path="tenant/me"
              element={<Navigate to="/settings/company" replace />}
            />
            <Route
              path="tenants"
              element={
                <RoleRoute roles={[SUPER_ADMIN]}>
                  <TenantsPage />
                </RoleRoute>
              }
            />
            <Route
              path="billing"
              element={
                <AdminRoute>
                  {user?.attributes?.is_super_admin ? (
                    <SettingsPage section="billing" />
                  ) : (
                    <SectionLayout title="Ajustes" menu={<SettingsMenu />}>
                      <BillingPage />
                    </SectionLayout>
                  )}
                </AdminRoute>
              }
            />
            <Route
              path="video/*"
              element={
                <AdminRoute>
                  <SectionLayout title="Ajustes" menu={<SettingsMenu />}>
                    <VideoPage />
                  </SectionLayout>
                </AdminRoute>
              }
            />
            <Route
              path="whatsapp"
              element={
                <AdminRoute>
                  <SectionLayout title="Ajustes" menu={<SettingsMenu />}>
                    <div style={{ padding: 24 }}>
                      <TenantWhatsappSettings />
                    </div>
                  </SectionLayout>
                </AdminRoute>
              }
            />
            <Route
              path="emergency-calls"
              element={
                <AdminRoute>
                  <SectionLayout title="Ajustes" menu={<SettingsMenu />}>
                    <div style={{ padding: 24 }}>
                      <EmergencyCallBridges />
                    </div>
                  </SectionLayout>
                </AdminRoute>
              }
            />
            <Route
              path="global-users"
              element={
                <RoleRoute roles={[SUPER_ADMIN]}>
                  <SettingsPage section="users" />
                </RoleRoute>
              }
            />
            <Route
              path="help"
              element={
                <RoleRoute roles={[SUPER_ADMIN]}>
                  <SectionLayout title="Ajustes" menu={<SettingsMenu />}>
                    <HelpEditor />
                  </SectionLayout>
                </RoleRoute>
              }
            />
            <Route
              path="company"
              element={
                <AdminRoute>
                  <SettingsPage section="company" />
                </AdminRoute>
              }
            />
            <Route
              path="company-billing"
              element={
                <RoleRoute roles={[SUPER_ADMIN]}>
                  <SettingsPage section="billing" />
                </RoleRoute>
              }
            />
            <Route
              path="audit"
              element={
                <AuditRoute>
                  <SettingsPage section="audit" />
                </AuditRoute>
              }
            />
            <Route
              index
              element={<Navigate to="/settings/account" replace />}
            />
            <Route path="account" element={<AccountPage />} />
            <Route
              path="devices"
              element={
                <RoleRoute roles={[ADMIN, MANAGER]}>
                  <AppearanceDevicesPage />
                </RoleRoute>
              }
            />
            <Route
              path="users"
              element={
                <AdminRoute>
                  <AdminUsersPage />
                </AdminRoute>
              }
            />
            <Route
              path="*"
              element={<Navigate to="/settings/account" replace />}
            />
          </Route>

          <Route
            path="events"
            element={<Navigate to="/reports/events" replace />}
          />
          <Route path="reports">
            <Route index element={<Navigate to="/reports/events" replace />} />
            <Route
              path="combined"
              element={<Navigate to="/reports" replace />}
            />
            <Route path="chart" element={<Navigate to="/reports" replace />} />
            <Route path="events" element={<EventReportPage />} />
            <Route path="geofences" element={<GeofenceReportPage />} />
            <Route path="route" element={<Navigate to="/replay" replace />} />
            <Route path="stops" element={<Navigate to="/reports" replace />} />
            <Route
              path="summary"
              element={<Navigate to="/reports" replace />}
            />
            <Route path="trips" element={<TripReportPage />} />
            <Route
              path="scheduled"
              element={<Navigate to="/reports" replace />}
            />
            <Route
              path="statistics"
              element={<Navigate to="/reports" replace />}
            />
            <Route path="audit" element={<Navigate to="/reports" replace />} />
            <Route path="logs" element={<Navigate to="/reports" replace />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  );
};

export default Navigation;
