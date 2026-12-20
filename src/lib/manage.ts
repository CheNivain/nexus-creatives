import { z } from "zod";

export function portalSlug(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "");
}

export const email = z
  .email("Enter a valid email address")
  .max(254)
  .toLowerCase();
export const phone = z
  .string()
  .trim()
  .max(28)
  .refine(
    (value) =>
      /^\+?[\d ().-]+$/.test(value) &&
      /^[0-9]{7,15}$/.test(value.replace(/\D/g, "")),
    "Use a phone number with 7 to 15 digits",
  );
const website = z
  .url({
    protocol: /^https?$/,
    error: "Enter a website beginning with https://",
  })
  .max(500);
const brandColor = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i, "Use a hex colour such as #5644ec");
const label = z
  .string()
  .trim()
  .min(2, "Enter at least two characters")
  .max(100);

export const portalInput = z.object({
  name: label,
  slug: z
    .string()
    .min(3, "Use at least three characters")
    .max(60)
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      "Use lowercase letters, numbers and single hyphens",
    ),
  description: z.string().trim().max(900),
  address: z.string().trim().max(300),
  phone: phone.or(z.literal("")),
  whatsapp: phone.or(z.literal("")),
  email,
  website: website.or(z.literal("")),
  color: brandColor,
  hours: z.string().trim().max(240),
  services: z
    .array(z.string().trim().min(1).max(80))
    .min(1, "Add at least one service")
    .max(40)
    .refine(
      (items) =>
        new Set(items.map((s) => s.toLowerCase())).size === items.length,
      "Use each service only once",
    ),
});

export type PortalInput = z.infer<typeof portalInput>;

export function formatRupees(amount: number) {
  return (
    "LKR " +
    Number(amount).toLocaleString("en-LK", { maximumFractionDigits: 2 })
  );
}

export function formatBytes(bytes: number) {
  if (Number(bytes) === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const unit = Math.min(
    units.length - 1,
    Math.floor(Math.log(Number(bytes)) / Math.log(1024)),
  );
  return (
    (Number(bytes) / 1024 ** unit).toLocaleString("en", {
      maximumFractionDigits: 1,
    }) +
    " " +
    units[unit]
  );
}

export const staffRoles = ["designer", "production", "owner"] as const;
export type StaffRole = (typeof staffRoles)[number];

export const contactInput = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1).max(120),
  company: z.string().trim().max(160),
  email,
  phone: phone.or(z.literal("")),
});

export type Contact = z.infer<typeof contactInput> & {
  id: string;
  orders: number;
  last_order: string | null;
};
export type TeamData = {
  members: {
    id: string;
    name: string;
    email: string;
    role: StaffRole;
    created_at: string;
  }[];
  invitations: {
    id: string;
    email: string;
    role: StaffRole;
    expires_at: string;
  }[];
};

export const subscriptionStates = [
  "pending",
  "trial",
  "active",
  "suspended",
] as const;
export type Usage = {
  id: string;
  name: string;
  slug: string;
  status: (typeof subscriptionStates)[number];
  plan_id: string;
  trial_ends_at: string | null;
  created_at: string;
  seats: number;
  requests: number;
  bytes: number;
  uploads_30d: number;
  volume_30d: number;
  average_file: number;
  orders_30d: number;
};

export const planInput = z.object({
  id: z.string().regex(/^[a-z0-9-]{2,40}$/),
  name: label,
  price: z.coerce.number().int().min(0).max(1_000_000_000),
  staff_limit: z.coerce.number().int().min(1).max(10_000),
  request_limit: z.coerce.number().int().min(1).max(10_000_000),
  storage_limit: z.coerce
    .number()
    .int()
    .min(1_048_576)
    .max(1_099_511_627_776_000),
});

export const configInput = z.object({
  trial_days: z.coerce.number().int().min(1).max(365),
  auto_approve: z
    .enum(["true", "false"])
    .transform((value) => value === "true"),
  max_file_mb: z.coerce.number().int().min(1).max(25),
});

export type PlatformData = {
  businesses: Usage[];
  plans: import("./types").Plan[];
  config: z.infer<typeof configInput>;
  users: {
    id: string;
    email: string;
    name: string;
    created_at: string;
    platform_admin: boolean;
    disabled: boolean;
  }[];
  audit: {
    id: string;
    name: string | null;
    business: string | null;
    created_at: string;
    action: string;
    details: Record<string, unknown>;
  }[];
};
