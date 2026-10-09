import { useMemo, useState } from "react";
import PropTypes from "prop-types";
import {
  Paper,
  TableContainer,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  TableSortLabel,
  TablePagination,
  Skeleton,
} from "@mui/material";
import EmptyState from "./EmptyState";
export default function DataTable({
  columns,
  rows = [],
  loading = false,
  total = rows.length,
  page = 0,
  onPageChange,
  pageSize = 20,
  rowKey = "id",
  emptyTitle,
  emptySubtitle,
  rowSx,
  onRowClick,
}) {
  const [sort, setSort] = useState(null);
  const ordered = useMemo(
    () =>
      sort
        ? [...rows].sort(
            (a, b) =>
              String(a[sort.key] ?? "").localeCompare(
                String(b[sort.key] ?? ""),
                undefined,
                { numeric: true },
              ) * (sort.desc ? -1 : 1),
          )
        : rows,
    [rows, sort],
  );
  return (
    <Paper variant="outlined" sx={{ overflow: "hidden", borderRadius: "12px" }}>
      <TableContainer>
        <Table stickyHeader>
          <TableHead>
            <TableRow>
              {columns.map((c) => (
                <TableCell key={c.key}>
                  {c.sortable ? (
                    <TableSortLabel
                      active={sort?.key === c.key}
                      direction={sort?.desc ? "desc" : "asc"}
                      onClick={() =>
                        setSort({
                          key: c.key,
                          desc: sort?.key === c.key && !sort.desc,
                        })
                      }
                    >
                      {c.label}
                    </TableSortLabel>
                  ) : (
                    c.label
                  )}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {loading
              ? Array.from({ length: 5 }, (_, i) => (
                  <TableRow key={i}>
                    {columns.map((c) => (
                      <TableCell key={c.key}>
                        <Skeleton />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : ordered.map((row) => (
                  <TableRow
                    hover
                    key={row[rowKey]}
                    sx={rowSx?.(row)}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                  >
                    {columns.map((c) => (
                      <TableCell key={c.key}>
                        {c.render ? c.render(row) : row[c.key]}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
          </TableBody>
        </Table>
      </TableContainer>
      {!loading && !rows.length && (
        <EmptyState title={emptyTitle} subtitle={emptySubtitle} />
      )}{" "}
      {onPageChange && (
        <TablePagination
          component="div"
          count={total}
          page={page}
          rowsPerPage={pageSize}
          rowsPerPageOptions={[pageSize]}
          onPageChange={(_, p) => onPageChange(p)}
        />
      )}
    </Paper>
  );
}
DataTable.propTypes = {
  columns: PropTypes.array.isRequired,
  rows: PropTypes.array,
  loading: PropTypes.bool,
  total: PropTypes.number,
  page: PropTypes.number,
  onPageChange: PropTypes.func,
  pageSize: PropTypes.number,
  rowKey: PropTypes.string,
  emptyTitle: PropTypes.string,
  emptySubtitle: PropTypes.string,
  rowSx: PropTypes.func,
  onRowClick: PropTypes.func,
};
