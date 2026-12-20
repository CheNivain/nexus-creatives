// Private service for the Netlify runtime. It accepts no raw SQL or browser credentials.
const reply = (value, status = 200) =>
  Response.json(value, { status, headers: { "cache-control": "no-store" } });
export default {
  async fetch(request, env) {
    if (
      request.method !== "POST" ||
      !env.SERVICE_KEY ||
      request.headers.get("Authorization") !== "Bearer " + env.SERVICE_KEY
    )
      return reply({}, 403);
    const db = env.DB;
    const { op, id, payload, revision, files } = await request.json();
    if (op === "read")
      return reply(
        await db
          .prepare("SELECT revision,payload FROM pilot WHERE id=1")
          .first(),
      );
    if (op === "file") {
      const rows = await db
        .prepare("SELECT data FROM private_files WHERE id=? ORDER BY part")
        .bind(id)
        .all();
      return reply(
        { data: rows.results.map((r) => r.data).join("") },
        rows.results.length ? 200 : 404,
      );
    }
    if (op === "limit") {
      const t = Date.now();
      const row = await db
        .prepare(
          "INSERT INTO limits VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET hits=CASE WHEN expiry<? THEN 1 ELSE hits+1 END,expiry=CASE WHEN expiry<? THEN excluded.expiry ELSE expiry END RETURNING hits",
        )
        .bind(id, t + 600000, t, t)
        .first();
      if (Math.random() < 0.02)
        await db.prepare("DELETE FROM limits WHERE expiry<?").bind(t).run();
      return reply(row);
    }
    if (
      op === "commit" &&
      Number.isInteger(revision) &&
      typeof payload === "string" &&
      Array.isArray(files)
    ) {
      if (payload.length > 1750000)
        return reply({ error: "Pilot data capacity reached" }, 413);
      const ops = [];
      // The batch runs as one transaction. Every statement tests the same previous
      // revision. A stale submitter cannot add files, approve or change a job.
      for (const file of files) {
        for (let i = 0; i < file.data.length; i += 800000) {
          ops.push(
            db
              .prepare(
                "INSERT INTO private_files(id,part,data) SELECT ?,?,? FROM pilot WHERE id=1 AND revision=?",
              )
              .bind(
                file.id,
                i / 800000,
                file.data.slice(i, i + 800000),
                revision,
              ),
          );
        }
      }
      ops.push(
        db
          .prepare(
            "UPDATE pilot SET revision=revision+1,payload=? WHERE id=1 AND revision=?",
          )
          .bind(payload, revision),
      );
      const result = await db.batch(ops);
      if (result.at(-1).meta.changes !== 1)
        return reply({ error: "Concurrent change" }, 409);
      return reply({ ok: true });
    }
    return reply({}, 400);
  },
};
