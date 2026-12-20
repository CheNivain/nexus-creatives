import { db, local } from "@/server/core";
import { current } from "@/server/auth";
import { Landing } from "@/components/landing";
import type { Plan } from "@/lib/types";
export const dynamic = "force-dynamic";
export default async function Home() {
  const [session, plans, [settings]] = await Promise.all([
    current(),
    db<
      Plan[]
    >`select id,name,price,storage_limit::float8 as storage_limit,staff_limit,request_limit from plans order by price`,
    db`select trial_days from platform_settings`,
  ]);
  return (
    <Landing
      plans={plans}
      trial={settings.trial_days}
      local={local}
      signedIn={!!session}
    />
  );
}
