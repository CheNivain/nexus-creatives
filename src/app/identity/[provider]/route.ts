import { cookies } from "next/headers";
import { begin, configured, flowCookie, flowSeconds } from "@/pilot/oidc";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { provider } = await params;
  if (!configured(provider)) return new Response(null, { status: 404 });
  const next = new URL(req.url).searchParams.get("next") ?? "";
  const { cookie, url } = await begin(provider, next);
  (await cookies()).set({
    ...flowCookie(provider),
    value: cookie,
    maxAge: flowSeconds,
  });
  return new Response(null, {
    status: 303,
    headers: { Location: url.href, "Cache-Control": "no-store" },
  });
}
