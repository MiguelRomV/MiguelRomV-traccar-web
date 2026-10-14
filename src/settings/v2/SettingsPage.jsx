import { useEffect, useState } from "react";
import { Alert, Box } from "@mui/material";
import SectionLayout from "../../common/components/v2/SectionLayout";
import PageHeader from "../../common/components/v2/PageHeader";
import SettingsMenu from "../components/SettingsMenu";
import ConsolidatedUsers from "../../super/ConsolidatedUsers";
import AuditTable from "../../super/AuditEvents";
import CompanyPage from "./CompanyPage";
import CompanyBilling from "../../super/CompanyBilling";
import { api } from "./api";
export default function SettingsPage({ section }) {
  const [tenants, setTenants] = useState([]),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    if (section === "users")
      api("/api/super/tenants")
        .then((v) => {
          if (active) setTenants(v.items);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    return () => {
      active = false;
    };
  }, [section]);
  return (
    <SectionLayout title="Ajustes" menu={<SettingsMenu />}>
      <Box sx={{ p: { xs: 2, md: 4 } }}>
        <PageHeader
          title={
            {
              users: "Usuarios Globales",
              audit: "Auditoría",
              company: "Mi Empresa",
              billing: "Cobros",
            }[section]
          }
          subtitle="Administra la información de tu organización."
        />
        {error && <Alert severity="error">{error}</Alert>}
        {section === "users" ? (
          <ConsolidatedUsers tenants={tenants} />
        ) : section === "audit" ? (
          <AuditTable />
        ) : section === "company" ? (
          <CompanyPage />
        ) : (
          <CompanyBilling />
        )}
      </Box>
    </SectionLayout>
  );
}
