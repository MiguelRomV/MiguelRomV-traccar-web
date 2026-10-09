import PropTypes from "prop-types";
import { Button as MuiButton } from "@mui/material";
export default function Button({ variant = "primary", size = "md", ...props }) {
  return (
    <MuiButton
      variant={
        ["primary", "danger"].includes(variant)
          ? "contained"
          : variant === "ghost"
            ? "text"
            : "outlined"
      }
      color={variant === "danger" ? "error" : "primary"}
      size={{ sm: "small", md: "medium", lg: "large" }[size]}
      {...props}
    />
  );
}
Button.propTypes = {
  variant: PropTypes.oneOf([
    "primary",
    "secondary",
    "danger",
    "ghost",
    "outline",
  ]),
  size: PropTypes.oneOf(["sm", "md", "lg"]),
};
