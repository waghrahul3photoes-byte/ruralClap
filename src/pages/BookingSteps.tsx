/* The four Booking wizard steps now live in src/components/booking (each step is
 * a pure presentational component with explicit props). This file is a re-export
 * barrel so page imports keep working unchanged. */
export { ProfessionalStep } from "../components/booking/ProfessionalStep";
export { SlotStep } from "../components/booking/SlotStep";
export { AddressStep } from "../components/booking/AddressStep";
export { ConfirmStep, Row } from "../components/booking/ConfirmStep";
