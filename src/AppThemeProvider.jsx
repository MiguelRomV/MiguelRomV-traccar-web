import { ThemeProvider } from "@mui/material";
import { CacheProvider } from "@emotion/react";
import createCache from "@emotion/cache";
import { prefixer } from "stylis";
import rtlPlugin from "stylis-plugin-rtl";
import createV2Theme from "./common/theme/v2/theme";
import Toast from "./common/components/v2/Toast";
import { useLocalization } from "./common/components/LocalizationProvider";

const cache = {
  ltr: createCache({
    key: "muiltr",
    stylisPlugins: [prefixer],
  }),
  rtl: createCache({
    key: "muirtl",
    stylisPlugins: [prefixer, rtlPlugin],
  }),
};

const AppThemeProvider = ({ children }) => {
  const { direction } = useLocalization();

  const themeInstance = createV2Theme(direction);

  return (
    <CacheProvider value={cache[direction]}>
      <ThemeProvider theme={themeInstance}>
        <Toast>{children}</Toast>
      </ThemeProvider>
    </CacheProvider>
  );
};

export default AppThemeProvider;
