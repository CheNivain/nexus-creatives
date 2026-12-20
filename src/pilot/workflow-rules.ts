import { z } from "zod";
import { isDeepStrictEqual } from "node:util";
import {
  APPROVAL_STATEMENT,
  specsSchema,
  type Approval,
  type ArtworkVersion,
  type CreativeRequest,
  type RequestDetail,
  type Status,
} from "@/lib/workflow";
import { fail } from "@/server/core";

export type Actor = RequestDetail["role"];
export const productionStages: Status[] = [
  "approved",
  "production",
  "ready",
  "delivery",
  "completed",
];
export const editable: Status[] = [
  "new",
  "review",
  "quotation",
  "awaiting_info",
  "assigned",
  "designing",
  "pending",
  "changes",
  "approved",
];
export const note = z
  .string()
  .trim()
  .min(1, "Please enter a message.")
  .max(4000);

export function parseSpecs(form: FormData) {
  const raw = z.string().max(26000).parse(form.get("specs"));
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    fail("Invalid print specifications.");
  }
  return specsSchema.parse(data);
}

export function permit(
  role: Actor,
  status: Status,
  roles: Actor[],
  stages?: Status[],
) {
  if (!roles.includes(role)) fail("Access denied.", 403);
  if (stages && !stages.includes(status))
    fail("This action is unavailable at the current stage.", 409);
}

// Production must not rely on a status flag alone. Recheck the immutable
// evidence before every production update and production file disclosure.
export function isApproved(
  request: CreativeRequest,
  proof?: ArtworkVersion,
  approval?: Approval,
) {
  return Boolean(
    proof &&
    approval &&
    productionStages.includes(request.status) &&
    proof.id === approval.version_id &&
    proof.file_id === approval.file_id &&
    proof.file.id === approval.file_id &&
    proof.file.checksum === approval.checksum &&
    approval.statement === APPROVAL_STATEMENT &&
    isDeepStrictEqual(proof.specs, approval.specs) &&
    isDeepStrictEqual(request.specs, approval.specs),
  );
}

export function transition(
  form: FormData,
  request: CreativeRequest,
  actor: Actor,
  approved: boolean,
) {
  const target = z
    .enum([
      "review",
      "awaiting_info",
      "designing",
      "cancelled",
      "production",
      "ready",
      "delivery",
      "completed",
    ])
    .parse(form.get("status"));
  switch (target) {
    case "review":
      permit(actor, request.status, ["owner"], ["new", "awaiting_info"]);
      break;
    case "awaiting_info":
      permit(
        actor,
        request.status,
        ["owner"],
        ["review", "assigned", "quotation"],
      );
      break;
    case "designing":
      permit(
        actor,
        request.status,
        ["designer", "owner"],
        ["assigned", "changes"],
      );
      break;
    case "cancelled":
      permit(actor, request.status, ["owner"], editable);
      break;
    default:
      permit(actor, request.status, ["production", "owner"]);
      if (!approved)
        fail(
          "The latest proof and specifications need approval before production.",
          409,
        );
      if (target === "production")
        permit(actor, request.status, ["owner", "production"], ["approved"]);
      else if (target === "completed")
        permit(
          actor,
          request.status,
          ["owner", "production"],
          ["delivery", "ready"],
        );
      else {
        permit(actor, request.status, ["owner", "production"], ["production"]);
        if (
          target !==
          (request.specs.fulfilment === "delivery" ? "delivery" : "ready")
        )
          fail("Wrong fulfilment method.", 409);
      }
  }
  return target;
}
