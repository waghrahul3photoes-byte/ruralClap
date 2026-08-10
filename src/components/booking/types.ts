import type { ServiceDetail } from "../../lib/types";

/* Shared shapes for the booking wizard steps (from the service-detail payload). */
export type BookingProvider = ServiceDetail["providers"][number];
export type BookingService = ServiceDetail["service"];
