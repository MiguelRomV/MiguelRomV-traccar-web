import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { BrowserRouter } from "react-router-dom";
import { ThemeProvider, CssBaseline } from "@mui/material";
import createV2Theme from "../../src/common/theme/v2/theme";
import { LocalizationProvider } from "../../src/common/components/LocalizationProvider";
import store, { sessionActions, devicesActions } from "../../src/store";
import MainMap from "../../src/main/MainMap";
import { map } from "../../src/map/core/MapView";
const attributes = {
  language: "es",
  map: "osm",
  activeMapStyles: "osm",
  mapLiveRoutes: "none",
};
store.dispatch(sessionActions.updateServer({ attributes, map: "osm" }));
store.dispatch(
  sessionActions.updateUser({
    id: 991,
    name: "QA local",
    attributes: { ...attributes, role: "ADMIN" },
  }),
);
store.dispatch(
  devicesActions.refresh([
    { id: 991, name: "MOTO QA", category: "motorcycle", attributes: {} },
  ]),
);
window.__qaMap = map;
function Fixture() {
  const [position, setPosition] = useState(null);
  return (
    <>
      <div style={{ position: "fixed", zIndex: 2000, top: 5, left: 60 }}>
        <button
          onClick={() =>
            setPosition({
              id: 1,
              deviceId: 991,
              latitude: 18.437,
              longitude: -97.37748,
            })
          }
        >
          Seleccionar posición QA
        </button>
      </div>
      <div style={{ width: "100vw", height: "100vh" }}>
        <MainMap filteredPositions={[]} selectedPosition={position} />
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
          <Fixture />
        </BrowserRouter>
      </LocalizationProvider>
    </ThemeProvider>
  </Provider>,
);
