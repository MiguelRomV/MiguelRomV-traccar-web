import {
  Box,
  Typography,
  useMediaQuery,
  Step,
  StepLabel,
  Stepper,
} from "@mui/material";
import { colors, spacing } from "../../theme/v2/tokens";

export default function WizardStepper({ activeStep, steps }) {
  const mobile = useMediaQuery("(max-width: 767px)");
  return (
    <Box sx={{ my: mobile ? 2 : 0 }}>
      {mobile && (
        <Typography variant="body2" sx={{ mb: 1 }}>
          Paso {activeStep + 1} de {steps.length}: {steps[activeStep]}
        </Typography>
      )}
      <Stepper
        activeStep={activeStep}
        alternativeLabel
        sx={{
          my: mobile ? 0 : `${spacing.section}px`,
          "& .MuiStepLabel-labelContainer": {
            display: mobile ? "none" : undefined,
          },
          "& .MuiStepLabel-label": { fontSize: 14, color: colors.muted },
          "& .MuiStepLabel-label.Mui-active": {
            color: colors.text,
            fontWeight: 600,
          },
          "& .MuiStepIcon-root.Mui-active, & .MuiStepIcon-root.Mui-completed": {
            color: colors.primary,
          },
          "& .MuiStepConnector-line": { borderColor: colors.border },
        }}
      >
        {steps.map((label) => (
          <Step key={label}>
            <StepLabel>{label}</StepLabel>
          </Step>
        ))}
      </Stepper>
    </Box>
  );
}
