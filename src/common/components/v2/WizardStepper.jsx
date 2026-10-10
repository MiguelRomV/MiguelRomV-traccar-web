import { Step, StepLabel, Stepper } from "@mui/material";
import { colors, spacing } from "../../theme/v2/tokens";

export default function WizardStepper({ activeStep, steps }) {
  return (
    <Stepper
      activeStep={activeStep}
      alternativeLabel
      sx={{
        my: `${spacing.section}px`,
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
  );
}
