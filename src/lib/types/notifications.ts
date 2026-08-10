/* In-app notification centre (customer side). */

/** In-app notification centre feed item (GET /notifications). */
export type AppNotification = {
  id: number;
  booking_id: number | null;
  event: string;
  channel: string;
  status: string;
  recipient: string | null;
  title: string | null;
  body: string | null;
  link: string | null;
  read: boolean;
  created_at: string;
};
