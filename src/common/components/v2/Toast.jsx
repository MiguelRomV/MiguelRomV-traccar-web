import { createContext, use, useState, useCallback } from "react";
import PropTypes from "prop-types";
import { Alert, Box } from "@mui/material";
const Context = createContext(() => {});
export const useToast = () => use(Context);
export default function Toast({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((message, severity = "success") => {
    const id = crypto.randomUUID();
    setItems((v) => [...v, { id, message, severity }]);
    setTimeout(() => setItems((v) => v.filter((i) => i.id !== id)), 4000);
  }, []);
  return (
    <Context value={push}>
      {children}
      <Box
        sx={{
          position: "fixed",
          right: 24,
          bottom: 24,
          zIndex: 1400,
          display: "grid",
          gap: 1,
        }}
      >
        {items.map((i) => (
          <Alert
            key={i.id}
            severity={i.severity}
            variant="filled"
            onClose={() => setItems((v) => v.filter((x) => x.id !== i.id))}
          >
            {i.message}
          </Alert>
        ))}
      </Box>
    </Context>
  );
}
Toast.propTypes = { children: PropTypes.node };
