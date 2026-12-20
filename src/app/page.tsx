import { pilot, initialState } from "@/pilot/store";
import { cookies } from "next/headers";
import { unstable_cache } from "next/cache";
import { db, local } from "@/server/core";
import { current } from "@/server/auth";
import { Landing } from "@/components/landing";
import type { Plan } from "@/lib/types";
export const dynamic = "force-dynamic";
// Only public pricing is shared across requests. Private sessions stay uncached.
const pricing = unstable_cache(
  async () => {
    const [row] = await db<
      { plans: Plan[]; trial_days: number }[]
    >`select json_agg(p order by price) plans,(select trial_days from platform_settings) trial_days from plans p`;
    return row;
  },
  ["public-pricing"],
  { revalidate: 300 },
);
export default async function Home() {
  if (pilot) {
    const config = initialState();
    return (
      <Landing
        plans={config.plans}
        trial={config.config.trial_days}
        local={false}
        signedIn={(await cookies()).has("nc-session")}
      />
    );
  }
  const [session, offer] = await Promise.all([current(), pricing()]);
  return (
    <Landing
      plans={offer.plans}
      trial={offer.trial_days}
      local={local}
      signedIn={!!session}
    />
  );
}
