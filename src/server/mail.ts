import { db, local, readMessage } from "./core";
export async function deliver() {
  if (local || !process.env.RESEND_API_KEY || !process.env.MAIL_FROM) return;
  const batch =
    await db`update email_outbox set attempts=attempts+1,next_attempt=now()+interval '10 minutes'
 where id in (select id from email_outbox where next_attempt<=now() and attempts<8 order by created_at limit 10 for update skip locked) returning *`;
  for (const row of batch) {
    const mail = readMessage(row.payload);
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.RESEND_API_KEY,
        "Content-Type": "application/json",
        "Idempotency-Key": row.id,
      },
      signal: AbortSignal.timeout(7000),
      body: JSON.stringify({
        from: process.env.MAIL_FROM,
        to: [mail.email],
        subject: mail.title,
        text:
          mail.title +
          "\n\n" +
          mail.body +
          "\n\nOpen in Nexus Creatives\n" +
          mail.href +
          "\n\nNexus Creatives · Create. Collaborate. Approve.",
      }),
    });
    if (res.ok) await db`delete from email_outbox where id=${row.id}`;
  }
}
