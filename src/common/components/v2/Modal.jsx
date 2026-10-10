import PropTypes from "prop-types";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Slide,
} from "@mui/material";
function Transition(props) {
  return <Slide direction="up" {...props} />;
}
export default function Modal({
  open,
  onClose,
  title,
  children,
  actions,
  size = "md",
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth={false}
      slots={{ transition: Transition }}
      slotProps={{
        paper: {
          sx: {
            maxWidth: { sm: 480, md: 720, lg: 960, xl: 1440 }[size],
            width: "calc(100% - 32px)",
          },
        },
      }}
    >
      <DialogTitle sx={{ p: 3, fontSize: 24, fontWeight: 600 }}>
        {title}
      </DialogTitle>
      <DialogContent sx={{ px: 3, pb: 3 }}>{children}</DialogContent>
      {actions && (
        <DialogActions
          sx={{ p: 3, borderTop: "1px solid", borderColor: "divider" }}
        >
          {actions}
        </DialogActions>
      )}
    </Dialog>
  );
}
Modal.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func,
  title: PropTypes.string,
  children: PropTypes.node,
  actions: PropTypes.node,
  size: PropTypes.oneOf(["sm", "md", "lg", "xl"]),
};
