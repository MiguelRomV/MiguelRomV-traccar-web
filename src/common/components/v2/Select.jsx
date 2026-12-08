import PropTypes from "prop-types";
import { TextField, MenuItem } from "@mui/material";
export default function Select({ options = [], hint, ...props }) {
  return (
    <TextField select fullWidth helperText={hint} {...props}>
      {options.map((o) => (
        <MenuItem key={o.value} value={o.value}>
          {o.label}
        </MenuItem>
      ))}
    </TextField>
  );
}
Select.propTypes = { options: PropTypes.array, hint: PropTypes.string };
