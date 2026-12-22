import type { FileInfo } from "@/lib/types";
import { z } from "zod";

const note = z.string().trim().max(1000).optional();
export const specsSchema = z.object({
  kind: z.enum(["artwork", "design"]),
  width: z.number().positive().max(1_000_000).optional(),
  height: z.number().positive().max(1_000_000).optional(),
  unit: z.enum(["mm", "cm", "in"]),
  quantity: z.number().int().positive().max(100_000_000),
  material: note,
  colour: note,
  printing: note,
  fulfilment: z.enum(["collection", "delivery"]),
  address: note,
  instructions: note,
}).refine(s => s.fulfilment !== "delivery" || s.address?.trim(), {
  path: ["address"], message: "Enter a delivery address",
});
export type Specs = z.infer<typeof specsSchema>;

export const submissionSchema = z.object({
  business_id: z.uuid(),
  name: z.string().trim().min(1).max(120),
  email: z.email().max(255).toLowerCase(),
  company: z.string().trim().max(160).optional(),
  mobile: z.string().trim().regex(/^[+()\d\s.-]{7,24}$/, "Enter a valid phone number"),
  title: z.string().trim().min(1).max(200),
  category: z.string().trim().min(1).max(120),
  brief: z.string().trim().min(1).max(6000),
  specs: specsSchema,
  due_date: z.iso.date().optional(),
});
export type Submission = z.infer<typeof submissionSchema>;

export const APPROVAL_STATEMENT = "I have reviewed the artwork, spelling, dimensions, design and production specifications. I approve this exact version for production.";

export const STATUS_LABELS = {
  new: "New request",
  review: "Under review",
  awaiting_info: "Awaiting customer information",
  quotation: process.env.NEXT_PUBLIC_PILOT === "1" ? "Quotation issued" : "Quotation sent",
  assigned: "Assigned",
  designing: "Designing",
  pending: "Pending customer approval",
  changes: "Changes requested",
  approved: "Approved",
  production: "In production",
  ready: "Ready for collection",
  delivery: "Out for delivery",
  completed: "Completed",
  cancelled: "Cancelled",
} as const;
export type Status = keyof typeof STATUS_LABELS;
export const STATUSES = Object.keys(STATUS_LABELS) as Status[];
export type Priority = "low" | "normal" | "high" | "urgent";

export interface CreativeRequest {
  id: string;
  business_id: string;
  customer_id: string;
  reference: string;
  title: string;
  category: string;
  brief: string;
  specs: Specs;
  due_date: string | null;
  priority: Priority;
  designer_id: string | null;
  status: Status;
  revision: number;
  created_at: string;
  updated_at: string;
}
export interface ArtworkVersion {
  id: string;
  number: number;
  message: string;
  file_id: string;
  file: FileInfo;
  designer_id: string;
  designer_name: string;
  created_at: string;
  specs: Specs;
}
export interface Approval {
  id: string;
  version_id: string;
  file_id: string;
  checksum: string;
  customer_name: string;
  customer_email: string;
  statement: string;
  specs: Specs;
  created_at: string;
}
export interface RequestEvent {
  id: string;
  actor_name: string;
  kind: "status" | "comment" | "revision" | "artwork" | "approval" | "assignment" | "specs" | "clarification" | "quote" | "created" | "priority";
  message: string;
  status: Status;
  version_id: string | null;
  created_at: string;
}
export interface RequestDetail {
  request: CreativeRequest;
  role: "owner" | "designer" | "production" | "customer" | "guest" | "tracking";
  business: { name: string; slug: string; color: string; phone: string; email: string; whatsapp: string; logo: FileInfo | null };
  customer: { name: string; email: string; phone: string; company: string } | null;
  designer_name: string | null;
  designers: { id: string; name: string }[];
  versions: ArtworkVersion[]; // newest first
  approvals: Approval[]; // newest first
  events: RequestEvent[]; // oldest first
  attachments: FileInfo[];
}
