import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import {
  APPROVAL_STATEMENT,
  STATUS_LABELS,
  specsSchema,
  type RequestEvent,
  type Status,
} from "../src/lib/workflow";
import { seedFinance } from "./seed-finance";
import { seedFile } from "./seed-storage";
import type { Project } from "./seed-catalog";

export interface Person {
  id: string;
  email: string;
  name: string;
}
export interface SeedCustomer extends Person {
  customerId: string;
  project: Project;
}
export interface SeedStudio {
  businessId: string;
  owner: Person;
  designers: Person[];
  production: Person;
  customers: SeedCustomer[];
}

const recent: Status[] = [
  "pending",
  "changes",
  "production",
  "new",
  "assigned",
  "designing",
  "ready",
  "completed",
  "new",
  "quotation",
  "pending",
  "approved",
  "delivery",
  "review",
  "awaiting_info",
  "pending",
  "changes",
  "approved",
  "completed",
  "production",
  "designing",
  "new",
  "pending",
  "assigned",
  "review",
  "production",
  "completed",
  "ready",
  "pending",
  "changes",
  "quotation",
  "cancelled",
];
const repeat = [
  "",
  " · Reprint",
  " · Retail run",
  " · Second batch",
  " · Branch order",
  " · Sample run",
  " · Restock",
  " · First edition",
];
const hour = 3_600_000;

/**
 * Insert a legal path from intake to the target status. This runs through the
 * same constraints and triggers as an interactive request, including the
 * immutable version and sign-off checks. No temporary policy/trigger bypass.
 */
export async function seedOrder(
  sql: TransactionSql,
  storageDir: string,
  studio: SeedStudio,
  index: number,
  now: number,
) {
  const { businessId, owner, production, designers, customers } = studio;
  const customer = customers[index % customers.length];
  const project = customer.project;
  const edition = Math.floor(index / customers.length);
  const target: Status =
    recent[index] ?? (index % 19 === 0 ? "cancelled" : "completed");
  const designer =
    designers[(index + edition + Number(index % 4 === 3)) % designers.length];
  const title = project.title + repeat[edition];
  const requestId = randomUUID();
  const delivery =
    target === "delivery" || (target !== "ready" && index % 4 === 1);
  const artwork = index % 5 === 3;
  const quantity = project.quantity * (1 + (edition % 3));
  const specs = specsSchema.parse({
    kind: artwork ? "artwork" : "design",
    width: project.dimensions[0],
    height: project.dimensions[1],
    unit: "mm",
    quantity,
    material: project.material,
    colour: "Full colour (CMYK)",
    printing: "Digital, single-sided",
    fulfilment: delivery ? "delivery" : "collection",
    address: delivery ? index + 8 + " Lake View Lane, Colombo 06" : "",
    instructions: delivery
      ? "Call on arrival."
      : "Please message when the order is ready.",
  });

  const age =
    index < recent.length
      ? (7 + index * 33 + index * index * 13) / 60
      : 240 + (index - recent.length) * 68 + 12 * Math.sin(index);
  const duration =
    target === "new"
      ? 0
      : target === "completed"
        ? 89 + (index % 40)
        : 26 + (index % 8) * 6;
  const finish = now - age * hour;
  const created = new Date(finish - duration * hour);
  const last = new Date(finish);
  const due = new Date(
    index >= recent.length
      ? finish + 24 * hour
      : now + (((index * 5 + 2) % 11) - 1) * 24 * hour,
  );
  const priority = [
    "high",
    "urgent",
    "normal",
    "normal",
    "low",
    "high",
    "normal",
  ][index % 7];
  const common = { business_id: businessId, request_id: requestId };
  const [{ reference }] = await sql<{ reference: string }[]>`
    insert into requests(business_id,id,customer_id,reference,title,category,brief,specs,due_date,priority,created_at,updated_at)
    values (${businessId},${requestId},${customer.customerId},
      'NC-' || to_char(timezone('Asia/Colombo',${created}::timestamptz), 'YYYY') || '-' ||
         to_char(nextval('request_reference_seq'),'FM9999999999999990000'),
      ${title},${project.category},${project.brief},${sql.json(specs)},${due.toISOString().slice(0, 10)},${priority},${created},${created})
    returning reference`;
  if (artwork) {
    const file = await seedFile(
      sql,
      storageDir,
      businessId,
      project.art + "-1.jpg",
      project.art + "-reference.jpg",
      created,
    );
    await sql`insert into request_attachments ${sql({ ...common, file_id: file.id })}`;
  }

  const twoProofs = target !== "changes" && index % 3 !== 1;
  const stages: Status[] = ["new", "review"];
  if (target === "cancelled" || target === "awaiting_info") stages.push(target);
  else {
    stages.push("quotation", "assigned", "designing", "pending");
    if (twoProofs || target === "changes") stages.push("changes", "pending");
    stages.push(
      "approved",
      "production",
      delivery ? "delivery" : "ready",
      "completed",
    );
  }
  const finalStep = stages.lastIndexOf(target);
  let version: string | null = null;
  let file: { id: string; checksum: string } | null = null;
  let number = 0;
  const events = [];
  for (let step = 0; step <= finalStep; step++) {
    const status = stages[step];
    const time = new Date(
      created.getTime() + duration * hour * (step / Math.max(1, finalStep)),
    );
    let actor = owner;
    let kind: RequestEvent["kind"] = "status";
    let message: string = STATUS_LABELS[status];
    if (status === "new") {
      actor = customer;
      kind = "created";
      message = "Submitted " + title;
    } else if (status === "pending") {
      actor = designer;
      number++;
      version = randomUUID();
      const source =
        number === 2 || (!twoProofs && target !== "changes") ? 2 : 1;
      file = await seedFile(
        sql,
        storageDir,
        businessId,
        project.art + "-" + source + ".jpg",
        project.art + "-proof-v" + number + ".jpg",
        time,
      );
      kind = "artwork";
      message =
        number === 2
          ? project.response
          : "Here is the first proof for " +
            project.title +
            ". Please check all copy and dimensions before we print.";
      await sql`insert into artwork_versions ${sql({
        ...common,
        id: version,
        file_id: file.id,
        designer_id: actor.id,
        number,
        message,
        specs: sql.json(specs),
        created_at: time,
      })}`;
    } else if (status === "approved") {
      if (!file || !version)
        throw new Error("Missing artwork for " + reference);
      actor = customer;
      kind = "approval";
      message = "Approved version " + number + " for production.";
      await sql`insert into approvals ${sql({
        ...common,
        version_id: version,
        file_id: file.id,
        checksum: file.checksum,
        specs: sql.json(specs),
        customer_email: actor.email,
        customer_name: actor.name,
        statement: APPROVAL_STATEMENT,
        actor_id: actor.id,
        created_at: time,
      })}`;
    } else {
      if (status === "assigned") {
        kind = "assignment";
        message = "Assigned to " + designer.name;
      } else if (status === "designing") {
        actor = designer;
        message = "Started preparing the proof.";
      } else if (status === "awaiting_info") {
        kind = "clarification";
        message =
          "Could you confirm whether you need rounded corners or a straight trim?";
      } else if (status === "changes") {
        actor = customer;
        kind = "revision";
        message = project.feedback;
      } else if (status === "quotation") {
        kind = "quote";
        message = "Sent quotation QT-" + reference.slice(3);
        await seedFinance(sql, {
          businessId,
          requestId,
          ownerId: owner.id,
          project,
          quantity,
          index,
          target,
          quoted: time,
          finished: last,
          number: reference.slice(3),
        });
      } else if (
        ["production", "ready", "delivery", "completed"].includes(status)
      ) {
        actor = production;
      }
      await sql`update requests set status=${status},updated_at=${time},
        designer_id=case when ${status}='assigned' then ${designer.id}::uuid else designer_id end
        where id=${requestId} and business_id=${businessId}`;
    }
    const event = {
      ...common,
      actor_id: actor.id,
      actor_name: actor.name,
      kind,
      message,
      status,
      version_id: version,
      created_at: time,
    };
    events.push(event);
    if (status === "designing" && step < finalStep && index % 2 === 0) {
      events.push({
        ...event,
        kind: "comment",
        message: "Thanks! Please keep a clean margin around the trim.",
        actor_id: customer.id,
        actor_name: customer.name,
        created_at: new Date(time.getTime() + 4 * 60_000),
      });
    }
    const recipients: Partial<Record<Status, Person[]>> = {
      new: [owner],
      assigned: [designer],
      pending: [owner, customer],
      changes: [owner, designer],
      approved: [owner, designer, production],
      production: [customer],
      ready: [owner, customer],
      delivery: [customer],
      completed: [customer],
      awaiting_info: [customer],
      quotation: [customer],
    };
    const audience = recipients[status];
    if (audience && index < 20) {
      await sql`insert into notifications ${sql(
        audience.map((person) => ({
          ...common,
          user_id: person.id,
          title: STATUS_LABELS[status],
          body: reference + " · " + title,
          href: "/app/requests/" + requestId,
          created_at: time,
          read_at: index < 6 && step === finalStep ? null : last,
        })),
      )}`;
    }
  }
  await sql`insert into request_events ${sql(events)}`;
}
