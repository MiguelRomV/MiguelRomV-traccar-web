import Card from "./Card";
import { shadows } from "../../theme/v2/tokens";
import PropTypes from "prop-types";
import { Chip, TextField, InputAdornment } from "@mui/material";
import Search from "@mui/icons-material/Search";
export default function FilterBar({
  search,
  onSearch,
  placeholder = "Buscar",
  filters = [],
  value,
  onFilter,
  actions,
}) {
  return (
    <Card
      padding={2}
      sx={{
        boxShadow: shadows.sm,
        display: "flex",
        gap: 2,
        alignItems: "center",
        flexWrap: "wrap",
        mb: 4,
      }}
    >
      {onSearch && (
        <TextField
          size="small"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={placeholder}
          sx={{ minWidth: 240, flex: 1 }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <Search fontSize="small" />
                </InputAdornment>
              ),
            },
          }}
        />
      )}
      {filters.map((filter) => (
        <Chip
          key={filter.value}
          label={filter.label}
          color={value === filter.value ? "primary" : "default"}
          variant={value === filter.value ? "filled" : "outlined"}
          onClick={() => onFilter(filter.value)}
        />
      ))}
      {actions}
    </Card>
  );
}
FilterBar.propTypes = {
  search: PropTypes.string,
  onSearch: PropTypes.func,
  placeholder: PropTypes.string,
  filters: PropTypes.array,
  value: PropTypes.string,
  onFilter: PropTypes.func,
  actions: PropTypes.node,
};
