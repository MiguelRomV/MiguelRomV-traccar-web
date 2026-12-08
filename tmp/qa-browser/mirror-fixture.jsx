import { createRoot } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { ThemeProvider, CssBaseline } from "@mui/material";
import createV2Theme from "../../src/common/theme/v2/theme";
import MirrorShareModal from "../../src/mirror/MirrorShareModal";
import { openMirrorShare } from "../../src/mirror/share";

const state = {
  devices: {
    items: {
      991: { id: 991, name: "MOTO DT150 QA", category: "motorcycle" },
      992: { id: 992, name: "CAMIONETA QA", category: "car" },
    },
  },
  groups: { items: { 71: { id: 71, name: "Flota Tehuacán QA" } } },
};
const store = configureStore({ reducer: () => state });
createRoot(document.getElementById("root")).render(
  <Provider store={store}>
    <ThemeProvider theme={createV2Theme()}>
      <CssBaseline />
      <button onClick={() => openMirrorShare([991])}>
        Abrir fixture espejo
      </button>
      <MirrorShareModal />
    </ThemeProvider>
  </Provider>,
);
