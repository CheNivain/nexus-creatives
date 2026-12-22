import { cookies } from "next/headers";
import { configured, exchange, flowCookie, openFlow } from "@/pilot/oidc";
import { finishIdentity } from "@/pilot/identity";

type Route = { params: Promise<{ provider: string }> };
async function callback(req: Request, { params }: Route) {
  const { provider } = await params;
  if (!configured(provider)) return new Response(null, { status: 404 });
  const cookie = flowCookie(provider);
  const jar = await cookies();
  const proof = jar.get(cookie.name)?.value;
  const failure = new URL("/login?error=identity", process.env.APP_URL);
  let target = failure;
  try {
    if (
      !proof ||
      (provider === "apple" ? req.method !== "POST" : req.method !== "GET")
    )
      throw Error("Missing sign-in request.");
    const flow = await openFlow(provider, proof);
    let fields = new URL(req.url).searchParams;
    if (provider === "apple") {
      if (
        !req.headers
          .get("content-type")
          ?.toLowerCase()
          .startsWith("application/x-www-form-urlencoded") ||
        Number(req.headers.get("content-length")) > 16384
      )
        throw Error("Invalid sign-in form.");
      fields = new URLSearchParams(await req.text());
    }
    if (fields.get("state") !== flow.state) throw Error("Wrong state.");
    jar.set({ ...cookie, value: "", maxAge: 0 });
    if (flow.next) failure.searchParams.set("next", flow.next);
    const identity = await exchange(flow, fields);
    const path = await finishIdentity(identity);
    const destination = new URL(path, process.env.APP_URL);
    if (destination.origin === failure.origin) target = destination;
  } catch {
    // Do not echo upstream details, identity tokens or codes into errors or logs.
  }
  return new Response(null, {
    status: 303,
    headers: {
      Location: target.href,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
export { callback as GET, callback as POST };
