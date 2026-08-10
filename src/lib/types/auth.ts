/* Auth & account types. */

export type User = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  city: string | null;
  created_at: string;
};
