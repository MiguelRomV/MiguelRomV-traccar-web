import { useId } from "react";
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Drawer,
  IconButton,
  Stack,
  useMediaQuery,
} from "@mui/material";
import Close from "@mui/icons-material/Close";

export default function ResponsiveModal({
  open,
  onClose,
  title,
  children,
  actions,
  footer,
  size = "md",
  contentSx,
}) {
  const mobile = useMediaQuery("(max-width: 767px)"),
    id = useId();
  const paper = {
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    maxHeight: "90dvh",
    minWidth: 0,
    borderRadius: mobile ? "16px 16px 0 0" : 3,
    "& .MuiButton-root, & .MuiIconButton-root": { minHeight: 44, minWidth: 44 },
    "& .MuiFormControlLabel-root": { minHeight: 44 },
  };
  const contents = (
    <>
      <DialogTitle
        id={id}
        sx={{
          px: mobile ? 2 : 3,
          py: 2,
          fontSize: mobile ? 20 : 24,
          fontWeight: 600,
          flexShrink: 0,
          overflowWrap: "anywhere",
        }}
      >
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          gap={1}
          sx={{ width: "100%" }}
        >
          <span>{title}</span>
          {onClose && (
            <IconButton
              aria-label="Cerrar diálogo"
              onClick={onClose}
              sx={{ flexShrink: 0 }}
            >
              <Close />
            </IconButton>
          )}
        </Stack>
      </DialogTitle>
      <DialogContent
        data-testid="responsive-modal-content"
        sx={{
          px: mobile ? 2 : 3,
          py: 2,
          minHeight: 0,
          overflowY: "auto",
          overflowX: "hidden",
          flex: 1,
          "& > *": { minWidth: 0 },
          ...contentSx,
        }}
      >
        {children}
      </DialogContent>
      {(footer || actions || onClose) && (
        <DialogActions
          data-testid="responsive-modal-footer"
          sx={{
            px: mobile ? 2 : 3,
            py: 2,
            pb: mobile ? "max(16px,env(safe-area-inset-bottom))" : 2,
            flexShrink: 0,
            position: "sticky",
            bottom: 0,
            bgcolor: "background.paper",
            borderTop: "1px solid",
            borderColor: "divider",
            gap: 1,
            flexWrap: "wrap",
            "& > .MuiButton-root": {
              ml: "0 !important",
              flex: mobile ? "1 1 auto" : undefined,
            },
          }}
        >
          {footer || actions || <Button onClick={onClose}>Cerrar</Button>}
        </DialogActions>
      )}
    </>
  );
  return mobile ? (
    <Drawer
      anchor="bottom"
      open={open}
      onClose={onClose}
      sx={{ zIndex: (theme) => theme.zIndex.modal }}
      slotProps={{
        paper: {
          role: "dialog",
          "aria-modal": true,
          "aria-labelledby": id,
          sx: paper,
        },
      }}
    >
      {contents}
    </Drawer>
  ) : (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth={false}
      aria-labelledby={id}
      slotProps={{
        paper: {
          sx: {
            ...paper,
            width: "calc(100% - 48px)",
            maxWidth: { sm: 480, md: 720, lg: 960, xl: 1440 }[size],
          },
        },
      }}
    >
      {contents}
    </Dialog>
  );
}
