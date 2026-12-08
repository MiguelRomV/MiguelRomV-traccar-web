import { useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { useLocation } from "react-router-dom";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  Fab,
  IconButton,
  InputAdornment,
  Paper,
  Skeleton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import Close from "@mui/icons-material/Close";
import Search from "@mui/icons-material/Search";
import ExpandMore from "@mui/icons-material/ExpandMore";
import LinkOutlined from "@mui/icons-material/LinkOutlined";
import BuildOutlined from "@mui/icons-material/BuildOutlined";
import ChatBubbleOutline from "@mui/icons-material/ChatBubbleOutlineOutlined";
import NavigationIcon from "../common/components/navigationIcons";
import { cachedHelp, loadHelp } from "./helpSource";
import SafeMarkdown from "./SafeMarkdown";
import { recordHelpMetric } from "./contentLoader";
import { helpIndex, normalize, officeOpen, supportUrl } from "./search";
import { colors, shadows } from "../common/theme/v2/tokens";
import "./HelpWidget.css";
const categoryNavigation = {
  map: "map",
  commands: "commands",
  events: "notifications",
  reports: "reports",
  billing: "billing",
};
function CategoryIcon({ name }) {
  if (categoryNavigation[name]) {
    return <NavigationIcon name={categoryNavigation[name]} size={20} />;
  }
  const Icon = name === "mirror" ? LinkOutlined : BuildOutlined;
  return <Icon aria-hidden="true" sx={{ fontSize: 20, color: colors.muted }} />;
}
function Highlight({ text, query, ranges }) {
  const source = normalize(text),
    term = normalize(query.trim());
  const start = term ? source.indexOf(term) : -1;
  if (ranges?.length) {
    const marked = new Set(
      ranges.flatMap(([from, to]) =>
        Array.from({ length: to - from + 1 }, (_v, i) => from + i),
      ),
    );
    return Array.from(text).map((character, i) =>
      marked.has(i) ? (
        <mark
          key={i}
          style={{ background: colors.emptyAccent, color: colors.text }}
        >
          {character}
        </mark>
      ) : (
        character
      ),
    );
  }
  if (start < 0) return text;
  return (
    <>
      {text.slice(0, start)}
      <mark style={{ background: colors.emptyAccent, color: colors.text }}>
        {text.slice(start, start + term.length)}
      </mark>
      {text.slice(start + term.length)}
    </>
  );
}
export default function HelpWidget() {
  const user = useSelector((s) => s.session.user),
    location = useLocation();
  const [open, setOpen] = useState(
      () => sessionStorage.getItem("vigilateh:help-open") === "true",
    ),
    [query, setQuery] = useState(""),
    [debounced, setDebounced] = useState(""),
    [category, setCategory] = useState(false),
    [question, setQuestion] = useState(false),
    [votes, setVotes] = useState({}),
    [now, setNow] = useState(() => new Date());
  const buttonRef = useRef(null),
    searchRef = useRef(null);
  const [content, setContent] = useState(() => cachedHelp().content);
  const [loading, setLoading] = useState(true),
    [offline, setOffline] = useState(!navigator.onLine),
    [visibleHeight, setVisibleHeight] = useState(
      () => window.visualViewport?.height || window.innerHeight,
    );
  const index = useMemo(() => helpIndex(content), [content]);
  const [keyboardBottom, setKeyboardBottom] = useState(0);
  useEffect(() => {
    let active = true;
    const refresh = () =>
      loadHelp().then((value) => {
        if (active) {
          setContent(value);
          setLoading(false);
        }
      });
    refresh();
    window.addEventListener("vigilateh:help-updated", refresh);
    const connection = () => setOffline(!navigator.onLine),
      resize = () => {
        const viewport = window.visualViewport;
        setVisibleHeight(viewport?.height || window.innerHeight);
        setKeyboardBottom(
          viewport
            ? Math.max(
                0,
                window.innerHeight - viewport.height - viewport.offsetTop,
              )
            : 0,
        );
      };
    window.addEventListener("online", connection);
    window.addEventListener("offline", connection);
    window.visualViewport?.addEventListener("resize", resize);
    window.visualViewport?.addEventListener("scroll", resize);
    return () => {
      active = false;
      window.removeEventListener("vigilateh:help-updated", refresh);
      window.removeEventListener("online", connection);
      window.removeEventListener("offline", connection);
      window.visualViewport?.removeEventListener("resize", resize);
      window.visualViewport?.removeEventListener("scroll", resize);
    };
  }, []);
  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    loadHelp().then((value) => {
      if (active) {
        setContent(value);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [open]);
  const results = useMemo(
    () => (debounced.trim() ? index.search(normalize(debounced.trim())) : []),
    [index, debounced],
  );
  useEffect(() => {
    if (!debounced.trim() || results.length || loading) return undefined;
    const timer = setTimeout(
      () => recordHelpMetric("missing", debounced),
      1000,
    );
    return () => clearTimeout(timer);
  }, [debounced, results.length, loading]);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 150);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };
  useEffect(() => {
    sessionStorage.setItem("vigilateh:help-open", String(open));
    if (!open) return undefined;
    const timer = setTimeout(() => searchRef.current?.focus(), 50);
    const escape = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", escape);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  if (
    !user ||
    location.pathname.startsWith("/mirror/") ||
    location.pathname === "/login"
  )
    return null;
  const support = supportUrl(
    user.name,
    location.pathname,
    debounced.trim() && !results.length ? debounced : "",
    content.settings,
  );
  const questionView = (q, matches) => (
    <Accordion
      key={q.id}
      disableGutters
      elevation={0}
      expanded={question === q.id}
      onChange={(_e, expanded) => setQuestion(expanded ? q.id : false)}
      sx={{
        borderBottom: `1px solid ${colors.border}`,
        "&:before": { display: "none" },
      }}
    >
      <AccordionSummary
        expandIcon={<ExpandMore />}
        id={`help-${q.id}`}
        aria-controls={`help-answer-${q.id}`}
      >
        <Typography>
          <Highlight
            text={q.question}
            query={debounced}
            ranges={
              Array.isArray(matches)
                ? matches
                    .filter((m) => m.key === "title")
                    .flatMap((m) => m.indices)
                : undefined
            }
          />
        </Typography>
      </AccordionSummary>
      <AccordionDetails id={`help-answer-${q.id}`}>
        <SafeMarkdown
          text={q.answer}
          renderText={(text) => <Highlight text={text} query={debounced} />}
        />
        <Stack direction="row" alignItems="center" spacing={1} sx={{ mt: 1 }}>
          <Typography variant="caption">¿Te sirvió?</Typography>
          <Button
            aria-label={`Sí me sirvió: ${q.question}`}
            aria-pressed={votes[q.id] === "yes"}
            size="small"
            onClick={() => {
              setVotes({ ...votes, [q.id]: "yes" });
              recordHelpMetric("yes", q.id);
            }}
          >
            👍
          </Button>
          <Button
            aria-label={`No me sirvió: ${q.question}`}
            aria-pressed={votes[q.id] === "no"}
            size="small"
            onClick={() => {
              setVotes({ ...votes, [q.id]: "no" });
              recordHelpMetric("no", q.id);
            }}
          >
            👎
          </Button>
        </Stack>
        {votes[q.id] === "no" && (
          <Button
            component="a"
            target="_blank"
            rel="noopener noreferrer"
            href={support || undefined}
            disabled={!support}
          >
            Hablar con soporte
          </Button>
        )}
      </AccordionDetails>
    </Accordion>
  );
  return (
    <>
      <Tooltip title="¿Necesitas ayuda?">
        <Fab
          ref={buttonRef}
          aria-label={open ? "Cerrar ayuda" : "Abrir ayuda"}
          aria-expanded={open}
          aria-controls="help-panel"
          onClick={() => (open ? close() : setOpen(true))}
          sx={{
            position: "fixed",
            right: 16,
            bottom: 90,
            zIndex: 1201,
            width: 40,
            height: 40,
            minHeight: 40,
            bgcolor: colors.primary,
            color: colors.surface,
            boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
            fontSize: 18,
            "@media (min-width: 768px)": {
              right: 20,
              width: 44,
              height: 44,
              fontSize: 20,
            },
            fontWeight: 700,
            "&:hover": { bgcolor: colors.primary },
            transform: open ? "rotate(90deg)" : "rotate(0)",
            transition: "transform 200ms",
          }}
        >
          {open ? <Close /> : "?"}
        </Fab>
      </Tooltip>
      {open && (
        <Paper
          id="help-panel"
          role="dialog"
          aria-modal="false"
          aria-labelledby="help-heading"
          sx={{
            position: "fixed",
            right: { xs: 0, md: 20 },
            bottom: { xs: keyboardBottom, md: 88 },
            width: { xs: "100%", md: 380 },
            height: { xs: visibleHeight * 0.85, md: 520 },
            maxHeight: { md: "calc(100dvh - 108px)" },
            zIndex: 1200,
            borderRadius: { xs: "16px 16px 0 0", md: "16px" },
            boxShadow: shadows.md,
            bgcolor: colors.surface,
            color: colors.text,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          <Stack direction="row" alignItems="center" sx={{ p: 2 }}>
            <Box sx={{ flex: 1 }}>
              <Typography id="help-heading" variant="h3">
                Centro de ayuda
              </Typography>
              <Typography variant="caption">
                Encuentra respuestas rápidas
              </Typography>
            </Box>
            <IconButton aria-label="Cerrar panel de ayuda" onClick={close}>
              <Close />
            </IconButton>
          </Stack>
          <TextField
            inputRef={searchRef}
            size="small"
            sx={{
              mx: 2,
              mb: 1,
            }}
            placeholder="Busca: cortar motor, cuenta espejo, geocerca…"
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <Search />
                  </InputAdornment>
                ),
                endAdornment: query ? (
                  <InputAdornment position="end">
                    <IconButton
                      aria-label="Limpiar búsqueda"
                      size="small"
                      onClick={() => setQuery("")}
                    >
                      <Close fontSize="small" />
                    </IconButton>
                  </InputAdornment>
                ) : null,
              },
              htmlInput: {
                "aria-label": "Buscar en ayuda",
                className: "help-search-input",
              },
            }}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Box
            sx={{ flex: 1, minHeight: 0, overflowY: "auto", px: 1 }}
            aria-live="polite"
          >
            {offline && (
              <Alert severity="info">
                Sin conexión. Puedes consultar la ayuda guardada; WhatsApp
                requiere internet.
              </Alert>
            )}
            {content.unavailable && (
              <Alert severity="warning">
                No pudimos actualizar la ayuda. Vuelve a abrir el panel para
                intentarlo de nuevo.
              </Alert>
            )}
            {!loading && !content.categories.length && !content.unavailable && (
              <Typography sx={{ p: 2 }}>
                Estamos preparando las respuestas. Puedes contactar a un asesor.
              </Typography>
            )}
            {loading ? (
              <Stack spacing={1} sx={{ p: 2 }}>
                {[1, 2, 3, 4].map((n) => (
                  <Skeleton key={n} height={48} />
                ))}
              </Stack>
            ) : debounced.trim() ? (
              results.length ? (
                results.map(({ item, matches }) => (
                  <Box key={item.id}>
                    <Chip
                      size="small"
                      label={item.category}
                      sx={{ ml: 2, mt: 1 }}
                    />
                    {questionView(item, matches)}
                    <Typography
                      variant="caption"
                      sx={{ ml: 2, color: colors.muted }}
                    >
                      {item.keywords.map((keyword, i) => (
                        <span key={keyword}>
                          {i > 0 ? " · " : ""}
                          <Highlight
                            text={keyword}
                            query={debounced}
                            ranges={matches
                              .filter(
                                (m) => m.key === "terms" && m.refIndex === i,
                              )
                              .flatMap((m) => m.indices)}
                          />
                        </span>
                      ))}
                    </Typography>
                  </Box>
                ))
              ) : (
                <Box sx={{ p: 2 }}>
                  <Typography>No encontramos nada con esa búsqueda</Typography>
                  <Typography color="text.secondary">
                    Prueba con «motor», «espejo», «geocerca» o habla con un
                    asesor.
                  </Typography>
                </Box>
              )
            ) : (
              content.categories.map((c) => (
                <Accordion
                  key={c.id}
                  disableGutters
                  elevation={0}
                  expanded={category === c.id}
                  onChange={(_e, expanded) => {
                    setCategory(expanded ? c.id : false);
                    setQuestion(false);
                  }}
                >
                  <AccordionSummary
                    expandIcon={<ExpandMore />}
                    aria-controls={`help-category-${c.id}`}
                    id={`help-category-heading-${c.id}`}
                  >
                    <Typography
                      component="span"
                      sx={{
                        flex: 1,
                        display: "flex",
                        alignItems: "center",
                        gap: 1,
                      }}
                    >
                      <CategoryIcon name={c.icon} /> {c.name}
                    </Typography>
                    <Chip
                      size="small"
                      label={c.questions.filter((q) => q.active).length}
                    />
                  </AccordionSummary>
                  <AccordionDetails
                    id={`help-category-${c.id}`}
                    sx={{ p: 0, pl: 1 }}
                  >
                    {c.questions
                      .filter((q) => q.active)
                      .sort((a, b) => a.order - b.order)
                      .map(questionView)}
                  </AccordionDetails>
                </Accordion>
              ))
            )}
          </Box>
          <Box
            sx={{
              p: 2,
              borderTop: `1px solid ${colors.border}`,
              bgcolor: colors.surface,
              flexShrink: 0,
            }}
          >
            <Button
              fullWidth
              variant="contained"
              component="a"
              href={support || undefined}
              disabled={!support}
              startIcon={<ChatBubbleOutline />}
              target="_blank"
              rel="noopener noreferrer"
              sx={{ bgcolor: colors.primary, color: colors.text }}
            >
              Hablar con un asesor
            </Button>
            <Typography
              variant="caption"
              display="block"
              sx={{ mt: 1, textAlign: "center" }}
            >
              {officeOpen(now, content.settings?.support_hours) === false
                ? "Te responderemos en cuanto abramos"
                : content.settings?.support_hours ||
                  "Consulta el horario con soporte"}
            </Typography>
          </Box>
        </Paper>
      )}
    </>
  );
}
