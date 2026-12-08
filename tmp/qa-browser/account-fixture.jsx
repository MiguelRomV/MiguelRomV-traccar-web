import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { BrowserRouter, useLocation } from "react-router-dom";
import { ThemeProvider, CssBaseline } from "@mui/material";
import createV2Theme from "../../src/common/theme/v2/theme";
import { LocalizationProvider } from "../../src/common/components/LocalizationProvider";
import store, { sessionActions } from "../../src/store";
import AccountPage from "../../src/settings/v2/AccountPage";
import VideoPage from "../../src/video/VideoPage";
import SideNav from "../../src/common/components/SideNav";
import Toast from "../../src/common/components/v2/Toast";
const role = new URLSearchParams(location.search).get("role") || "VIEWER";
store.dispatch(sessionActions.updateServer({ attributes: { language: "es" } }));
store.dispatch(
  sessionActions.updateUser({
    id: 991,
    name: "Usuario QA",
    email: "qa@example.invalid",
    attributes: {
      language: "es",
      tenant_role: role,
      is_super_admin: role === "SUPER_ADMIN",
    },
  }),
);
function Fixture() {
  const path = useLocation().pathname;
  return (
    <>
      <SideNav />
      <div style={{ marginLeft: 64, height: "100vh" }}>
        {path.startsWith("/settings/video") ? <VideoPage /> : <AccountPage />}
      </div>
    </>
  );
}
createRoot(document.getElementById("root")).render(
  <Provider store={store}>
    <ThemeProvider theme={createV2Theme()}>
      <CssBaseline />
      <LocalizationProvider>
        <BrowserRouter>
          <Toast>
            <Fixture />
          </Toast>
        </BrowserRouter>
      </LocalizationProvider>
    </ThemeProvider>
  </Provider>,
);
