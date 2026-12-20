import { pilot } from "@/pilot/store";
import { pilotApi } from "@/pilot/api";
import { after } from "next/server";
import { z } from "zod";
import {
  db,
  RequestError,
  local,
  fail,
  limit,
  type Context,
} from "@/server/core";
import { current, authenticate, switchTo } from "@/server/auth";
import { serveFile, fileInfo } from "@/server/files";
import { manage } from "@/server/manage";
import { finance } from "@/server/finance";
import { workflow } from "@/server/workflow";
import { workspace } from "@/server/workspace";
import { deliver } from "@/server/mail";
type Route = { params: Promise<{ area: string; action: string }> };
function error(e: unknown) {
  let status = 500,
    message = "Could not complete this action. Please try again.";
  if (e instanceof RequestError) {
    status = e.status;
    message = e.message;
  } else if (e instanceof z.ZodError) {
    status = 400;
    message = e.issues
      .map((i) => [i.path.join(" "), i.message].filter(Boolean).join(" · "))
      .join(", ")
      .slice(0, 300);
  } else if (
    e instanceof Error &&
    "code" in e &&
    e.code === "P0001" &&
    e.message.endsWith("allowance reached")
  ) {
    status = 409;
    message = e.message;
  } else if (
    e instanceof Error &&
    "code" in e &&
    ["23505", "40001", "40P01"].includes(String(e.code))
  ) {
    status = 409;
    message = "This record has changed. Refresh and try again.";
  } else if (local) console.error(e);
  else console.error("Request failed", e instanceof Error ? e.name : "unknown");
  return Response.json({ error: message }, { status });
}
export async function GET(req: Request, route: Route) {
  try {
    const { area, action } = await route.params;
    if (area !== "file") fail("Not found.", 404);
    return await serveFile(req, action);
  } catch (e) {
    return error(e);
  }
}
async function dispatch(
  ctx: Context,
  area: string,
  action: string,
  form: FormData,
) {
  if (area === "auth") return authenticate(ctx, action, form);
  if (area === "public" && action === "business") {
    const [row] =
      await db`select b.id,b.name,b.slug,b.description,b.address,b.phone,b.whatsapp,b.email,b.website,b.color,b.logo_id,b.services,b.hours,to_jsonb(f) as logo from businesses b left join files f on f.id=b.logo_id and f.business_id=b.id where (b.status='active' or (b.status='trial' and b.trial_ends_at>now())) and b.slug=${String(form.get("slug"))}`;
    if (!row) fail("Studio unavailable.", 404);
    row.logo_url = row.logo ? fileInfo(row.logo).url : null;
    delete row.logo;
    return row;
  }
  if (area === "manage") return manage(ctx, action, form);
  if (area === "workflow") return workflow(ctx, action, form);
  if (area === "finance") return finance(ctx, action, form);
  if (area === "workspace") return workspace(ctx, action, form);
  fail("Not found.", 404);
}
export async function POST(req: Request, route: Route) {
  try {
    const { area, action } = await route.params;
    const from = req.headers.get("origin");
    const origin = local
      ? from || new URL(req.url).origin
      : new URL(process.env.APP_URL!).origin;
    if (
      (from && from !== origin) ||
      (!from && req.headers.get("x-nexus") !== "1") ||
      req.headers.get("sec-fetch-site") === "cross-site"
    )
      fail("Invalid origin.", 403);
    const ip =
      req.headers.get("x-nf-client-connection-ip") ||
      req.headers.get("x-real-ip") ||
      req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
      "local";
    if (pilot) {
      if (Number(req.headers.get("content-length")) > 3300000)
        fail("Choose files under 3 MB combined.", 413);
      const result = await pilotApi(
        area,
        action,
        origin,
        ip,
        await req.formData(),
      );
      return result instanceof Response
        ? result
        : Response.json(result, { headers: { "Cache-Control": "no-store" } });
    }
    if (Number(req.headers.get("content-length")) > 80 * 1024 * 1024)
      fail("Limit uploads to 80 MB per submission.", 413);
    if (
      ["login", "register", "forgot", "submit", "wake", "reset"].includes(
        action,
      )
    )
      await limit(ip + "/" + area + "/" + action, local ? 120 : 15);
    const session = area === "public" ? null : await current();
    const ctx = {
      origin,
      ip,
      user: session?.user ?? null,
      role: session?.role ?? null,
      businessId: session?.business?.id ?? null,
    };
    const form = await req.formData();
    const data = await dispatch(ctx, area, action, form);
    if (data instanceof Response) return data;
    if (
      area === "manage" &&
      data &&
      typeof data === "object" &&
      "switchTo" in data
    )
      await switchTo(String(data.switchTo));
    if (
      !local &&
      [
        "accept",
        "invite",
        "issue",
        "submit",
        "transition",
        "assign",
        "wake",
        "artwork",
        "revise",
        "approve",
        "comment",
        "specs",
      ].includes(action)
    )
      after(deliver);
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return error(e);
  }
}
