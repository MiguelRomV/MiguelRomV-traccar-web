import { useEffect, useState } from "react";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import ExpandMore from "@mui/icons-material/ExpandMore";
import ArrowUpward from "@mui/icons-material/ArrowUpward";
import ArrowDownward from "@mui/icons-material/ArrowDownward";
import Edit from "@mui/icons-material/Edit";
import DeleteOutline from "@mui/icons-material/DeleteOutlineOutlined";
import Modal from "../common/components/v2/Modal";
import { api } from "../settings/v2/api";
import { invalidateHelp } from "../help/helpSource";
import SafeMarkdown from "../help/SafeMarkdown";
const base = "/api/super/help/";
export default function HelpEditor() {
  const [data, setData] = useState({
      categories: [],
      questions: [],
      settings: {},
    }),
    [settings, setSettings] = useState({}),
    [edit, setEdit] = useState(null),
    [deletion, setDeletion] = useState(null),
    [confirmation, setConfirmation] = useState(""),
    [keyword, setKeyword] = useState(""),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [busy, setBusy] = useState(false),
    [drag, setDrag] = useState(null);
  const load = async () => {
    const value = await api(base + "categories");
    setData(value);
    setSettings(value.settings);
  };
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, []);
  const mutate = async (path, body, method = "PATCH") => {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await api(base + path, body, method);
      invalidateHelp();
      await load();
      setSuccess("Cambios guardados");
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const ordered = (kind, categoryId) =>
    data[kind]
      .filter((r) => kind === "categories" || r.category_id === categoryId)
      .sort((a, b) => a.order_index - b.order_index || a.id - b.id);
  const reorder = (kind, from, to, categoryId) => {
    if (busy || from === to) return;
    const rows = ordered(kind, categoryId),
      source = rows.findIndex((r) => r.id === from),
      target = rows.findIndex((r) => r.id === to);
    if (source < 0 || target < 0) return;
    const [row] = rows.splice(source, 1);
    rows.splice(target, 0, row);
    mutate("reorder", {
      [kind]: rows.map((r, i) => ({ id: r.id, order_index: i })),
    });
  };
  const startEdit = (kind, row) => {
    setKeyword("");
    setEdit({
      kind,
      row: row
        ? { ...row, keywords: [...(row.keywords || [])] }
        : kind === "categories"
          ? {
              name: "",
              icon: "problems",
              active: true,
              order_index: data.categories.length,
            }
          : {
              category_id: data.categories[0]?.id || "",
              question: "",
              answer: "",
              keywords: [],
              active: true,
              order_index: data.questions.length,
            },
    });
  };
  const update = (key, value) =>
    setEdit((old) => ({ ...old, row: { ...old.row, [key]: value } }));
  const addKeyword = () => {
    const value = keyword.trim();
    if (
      value &&
      !edit.row.keywords.includes(value) &&
      edit.row.keywords.length < 30
    )
      update("keywords", [...edit.row.keywords, value]);
    setKeyword("");
  };
  const save = async () => {
    const { kind, row } = edit,
      keys =
        kind === "categories"
          ? ["name", "icon", "active", "order_index"]
          : [
              "category_id",
              "question",
              "answer",
              "keywords",
              "active",
              "order_index",
            ],
      body = Object.fromEntries(keys.map((k) => [k, row[k]]));
    if (
      kind === "questions" &&
      keyword.trim() &&
      !body.keywords.includes(keyword.trim())
    )
      body.keywords = [...body.keywords, keyword.trim()];
    if (
      await mutate(
        kind + (row.id ? "/" + row.id : ""),
        body,
        row.id ? "PATCH" : "POST",
      )
    )
      setEdit(null);
  };
  const controls = (kind, row) => {
    const rows = ordered(kind, row.category_id),
      i = rows.findIndex((r) => r.id === row.id),
      label = row.name || row.question;
    return (
      <Stack
        direction="row"
        alignItems="center"
        flexWrap="wrap"
        onClick={(e) => e.stopPropagation()}
      >
        <Switch
          checked={row.active}
          disabled={busy}
          slotProps={{ input: { "aria-label": "Activo: " + label } }}
          onChange={(_, active) => mutate(kind + "/" + row.id, { active })}
        />
        <IconButton
          disabled={busy || i === 0}
          aria-label={"Subir: " + label}
          onClick={() => reorder(kind, row.id, rows[i - 1].id, row.category_id)}
        >
          <ArrowUpward fontSize="small" />
        </IconButton>
        <IconButton
          disabled={busy || i === rows.length - 1}
          aria-label={"Bajar: " + label}
          onClick={() => reorder(kind, row.id, rows[i + 1].id, row.category_id)}
        >
          <ArrowDownward fontSize="small" />
        </IconButton>
        <IconButton
          disabled={busy}
          aria-label={"Editar: " + label}
          onClick={() => startEdit(kind, row)}
        >
          <Edit fontSize="small" />
        </IconButton>
        <IconButton
          disabled={busy}
          aria-label={"Eliminar: " + label}
          onClick={() => {
            setDeletion({ kind, row });
            setConfirmation("");
          }}
        >
          <DeleteOutline fontSize="small" />
        </IconButton>
      </Stack>
    );
  };
  const dropProps = (kind, row) => ({
    draggable: !busy,
    onDragStart: (e) => {
      e.stopPropagation();
      setDrag({ kind, id: row.id, category_id: row.category_id });
      e.dataTransfer.setData("text/plain", String(row.id));
    },
    onDragOver: (e) => {
      if (drag?.kind === kind && drag.category_id === row.category_id)
        e.preventDefault();
    },
    onDrop: (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (drag?.kind === kind && drag.category_id === row.category_id)
        reorder(kind, drag.id, row.id, row.category_id);
      setDrag(null);
    },
    onDragEnd: () => setDrag(null),
  });
  return (
    <Box sx={{ p: { xs: 2, md: 3 }, minWidth: 0 }}>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        justifyContent="space-between"
        gap={2}
        sx={{ mb: 2 }}
      >
        <Box>
          <Typography variant="h4">Centro de ayuda</Typography>
          <Typography color="text.secondary">
            Edita las respuestas y el contacto de soporte. Arrastra para ordenar
            o usa las flechas.
          </Typography>
        </Box>
        <Button
          variant="contained"
          disabled={busy}
          onClick={() => startEdit("categories")}
        >
          Nueva categoría
        </Button>
      </Stack>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {success && (
        <Alert severity="success" sx={{ mb: 2 }}>
          {success}
        </Alert>
      )}
      <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
        <Typography variant="h6" sx={{ mb: 2 }}>
          Datos de soporte
        </Typography>
        <Stack direction="column" gap={2}>
          {[
            ["support_whatsapp", "WhatsApp"],
            ["support_hours", "Horario"],
            ["support_email", "Email"],
          ].map(([key, label]) => (
            <TextField
              key={key}
              fullWidth
              label={label}
              value={settings[key] || ""}
              onChange={(e) =>
                setSettings({ ...settings, [key]: e.target.value })
              }
            />
          ))}
          <Button
            disabled={busy}
            variant="contained"
            onClick={() =>
              mutate(
                "settings",
                Object.fromEntries(
                  ["support_whatsapp", "support_hours", "support_email"].map(
                    (key) => [key, settings[key] || ""],
                  ),
                ),
              )
            }
          >
            Guardar soporte
          </Button>
        </Stack>
      </Paper>
      {ordered("categories").map((c) => (
        <Accordion key={c.id} {...dropProps("categories", c)}>
          <AccordionSummary expandIcon={<ExpandMore />}>
            <Stack
              sx={{ width: "100%", minWidth: 0 }}
              direction={{ xs: "column", lg: "row" }}
              alignItems={{ xs: "start", lg: "center" }}
              justifyContent="space-between"
            >
              <Typography sx={{ overflowWrap: "anywhere" }}>
                {c.name}{" "}
                <Chip
                  size="small"
                  label={
                    data.questions.filter((q) => q.category_id === c.id).length
                  }
                />{" "}
                {!c.active && <Chip size="small" label="Inactiva" />}
              </Typography>
              <Box component="span">{controls("categories", c)}</Box>
            </Stack>
          </AccordionSummary>
          <AccordionDetails>
            <Button
              disabled={busy}
              onClick={() => {
                startEdit("questions");
                setEdit((old) => ({
                  ...old,
                  row: { ...old.row, category_id: c.id },
                }));
              }}
            >
              Nueva pregunta
            </Button>
            {ordered("questions", c.id).map((q) => (
              <Paper
                variant="outlined"
                key={q.id}
                {...dropProps("questions", q)}
                sx={{ p: 1.5, my: 1 }}
              >
                <Stack
                  direction={{ xs: "column", lg: "row" }}
                  justifyContent="space-between"
                  gap={1}
                >
                  <Box sx={{ minWidth: 0 }}>
                    <Typography
                      fontWeight={600}
                      sx={{ overflowWrap: "anywhere" }}
                    >
                      {q.question}
                      {(!q.answer?.trim() ||
                        q.answer.trim().startsWith("[Contenido pendiente")) && (
                        <Chip
                          label="Pendiente"
                          size="small"
                          color="warning"
                          sx={{ ml: 1 }}
                        />
                      )}
                    </Typography>
                    <Typography
                      color="text.secondary"
                      variant="body2"
                      sx={{ overflowWrap: "anywhere" }}
                    >
                      {q.keywords.join(" · ")}
                    </Typography>
                  </Box>
                  {controls("questions", q)}
                </Stack>
              </Paper>
            ))}
          </AccordionDetails>
        </Accordion>
      ))}
      {!data.categories.length && (
        <Typography>
          No hay categorías. Crea la primera para agregar preguntas.
        </Typography>
      )}
      <Modal
        open={!!edit}
        title={
          edit?.kind === "categories" ? "Editar categoría" : "Editar pregunta"
        }
        onClose={() => !busy && setEdit(null)}
        actions={
          <Button
            disabled={busy || !(edit?.row.name || edit?.row.question)?.trim()}
            variant="contained"
            onClick={save}
          >
            Guardar
          </Button>
        }
      >
        {edit && (
          <Stack gap={2} sx={{ pt: 1 }}>
            {error && <Alert severity="error">{error}</Alert>}
            {edit.kind === "categories" ? (
              <>
                <TextField
                  label="Nombre"
                  value={edit.row.name}
                  onChange={(e) => update("name", e.target.value)}
                  slotProps={{ htmlInput: { maxLength: 128 } }}
                />
                <TextField
                  label="Icono"
                  value={edit.row.icon || ""}
                  onChange={(e) => update("icon", e.target.value)}
                />
              </>
            ) : (
              <>
                <TextField
                  label="Categoría"
                  select
                  value={edit.row.category_id}
                  onChange={(e) =>
                    update("category_id", Number(e.target.value))
                  }
                >
                  {data.categories.map((c) => (
                    <MenuItem key={c.id} value={c.id}>
                      {c.name}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  label="Pregunta"
                  value={edit.row.question}
                  onChange={(e) => update("question", e.target.value)}
                  slotProps={{ htmlInput: { maxLength: 500 } }}
                />
                <TextField
                  label="Respuesta"
                  multiline
                  minRows={5}
                  value={edit.row.answer}
                  onChange={(e) => update("answer", e.target.value)}
                  helperText="Markdown simple: **negrita**, `código` y [enlace](https://…). No se admite HTML."
                  slotProps={{ htmlInput: { maxLength: 16000 } }}
                />
                <Paper variant="outlined" sx={{ p: 2 }}>
                  <Typography variant="caption">Vista previa</Typography>
                  <SafeMarkdown text={edit.row.answer} />
                </Paper>
                <Stack direction="row" gap={1}>
                  <TextField
                    fullWidth
                    label="Palabra clave"
                    value={keyword}
                    onChange={(e) => setKeyword(e.target.value)}
                    slotProps={{ htmlInput: { maxLength: 80 } }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addKeyword();
                      }
                    }}
                  />
                  <Button onClick={addKeyword}>Agregar</Button>
                </Stack>
                <Stack direction="row" flexWrap="wrap" gap={1}>
                  {edit.row.keywords.map((k, i) => (
                    <Chip
                      key={k + i}
                      label={k}
                      onDelete={() =>
                        update(
                          "keywords",
                          edit.row.keywords.filter((_, index) => index !== i),
                        )
                      }
                    />
                  ))}
                </Stack>
              </>
            )}
            <FormControlLabel
              label="Activo"
              control={
                <Switch
                  checked={edit.row.active}
                  onChange={(_, value) => update("active", value)}
                />
              }
            />
          </Stack>
        )}
      </Modal>
      <Modal
        open={!!deletion}
        onClose={() => !busy && setDeletion(null)}
        title="Eliminar contenido"
        actions={
          <>
            <Button
              disabled={busy}
              onClick={async () => {
                if (
                  await mutate(
                    deletion.kind + "/" + deletion.row.id,
                    {},
                    "DELETE",
                  )
                )
                  setDeletion(null);
              }}
            >
              Desactivar
            </Button>
            <Button
              color="error"
              disabled={busy || confirmation !== "ELIMINAR"}
              onClick={async () => {
                if (
                  await mutate(
                    deletion.kind + "/" + deletion.row.id,
                    { hard: true, confirm: confirmation },
                    "DELETE",
                  )
                )
                  setDeletion(null);
              }}
            >
              Eliminar definitivamente
            </Button>
          </>
        }
      >
        <Stack gap={2}>
          <Typography>
            Desactivar oculta el contenido y permite recuperarlo. El borrado
            definitivo también elimina las preguntas de una categoría y no se
            puede deshacer.
          </Typography>
          <TextField
            label="Escribe ELIMINAR para borrar definitivamente"
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
          />
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </Modal>
    </Box>
  );
}
