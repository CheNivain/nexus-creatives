export type Role =
  "owner" | "designer" | "production" | "customer" | "platform";
export interface User {
  id: string;
  email: string;
  name: string;
  phone: string;
  platform_admin: boolean;
  disabled: boolean;
}
export interface Plan {
  id: string;
  name: string;
  price: number;
  staff_limit: number;
  request_limit: number;
  storage_limit: number;
}
export interface Business {
  id: string;
  name: string;
  slug: string;
  description: string;
  address: string;
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
  color: string;
  logo_id: string | null;
  logo_url: string | null;
  services: string[];
  hours: string;
  plan_id: string;
  status: "trial" | "active" | "suspended" | "pending";
  trial_ends_at: string;
  created_at: string;
  updated_at: string;
  settings: Record<string, unknown>;
}
export interface Session {
  user: User;
  role: Role;
  business: Business | null;
}
export interface Customer {
  id: string;
  business_id: string;
  user_id: string | null;
  name: string;
  email: string;
  phone: string;
  company: string;
  created_at: string;
}
export interface FileInfo {
  id: string;
  name: string;
  mime: string;
  size: number;
  checksum: string;
  url: string;
}
