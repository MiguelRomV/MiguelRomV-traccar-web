import PropTypes from "prop-types";
import { Tabs as MuiTabs, Tab } from "@mui/material";
export default function Tabs({ items, value, onChange }) {
  return (
    <MuiTabs value={value} onChange={(_, v) => onChange(v)} sx={{ mb: 3 }}>
      {items.map((i) => (
        <Tab key={i.value} value={i.value} label={i.label} />
      ))}
    </MuiTabs>
  );
}
Tabs.propTypes = {
  items: PropTypes.array.isRequired,
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onChange: PropTypes.func.isRequired,
};
