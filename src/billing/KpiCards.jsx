import { Box, Card, CardContent, Typography } from "@mui/material";
export default function KpiCards({ data }) {
  const cards = [
    [
      "MRR",
      data?.mrr === undefined
        ? "—"
        : new Intl.NumberFormat("es-MX", {
            style: "currency",
            currency: "MXN",
          }).format(data.mrr),
    ],
    ["Clientes activos", data?.active_clients ?? "—"],
    ["Facturas vencidas", data?.overdue_invoices ?? "—"],
    ["Por vencer 7 días", data?.upcoming_due ?? "—"],
  ];
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "1fr 1fr", lg: "repeat(4,1fr)" },
        gap: 2,
        mb: 3,
      }}
    >
      {cards.map(([label, value]) => (
        <Card key={label}>
          <CardContent>
            <Typography color="text.secondary">{label}</Typography>
            <Typography variant="h4" color="#0A76C4">
              {value}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              — vs mes anterior
            </Typography>
          </CardContent>
        </Card>
      ))}
    </Box>
  );
}
