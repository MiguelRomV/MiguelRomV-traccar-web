import fetchOrThrow from "./fetchOrThrow";
export default async function recordReportExport(
  format,
  title,
  filename,
  sheets,
) {
  let rows = 0;
  sheets.forEach((items) => {
    rows += items.length;
  });
  await fetchOrThrow("/api/reports/export-audit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ format, title, filename, rows }),
  });
}
