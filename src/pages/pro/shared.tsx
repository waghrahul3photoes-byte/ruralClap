/* ---------- shared bits for the professional panel sections ---------- */

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export type ProProfileForm = {
  bio: string;
  locality: string;
  phone: string;
  experienceYears: string;
  proNotes: string;
  availability: string[];
};
