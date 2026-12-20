import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { ISql as DB } from "postgres";
import type { Approval } from "@/lib/workflow";
import { fail } from "./core";
import type { Access } from "./workflow-access";

type RecordData = Approval & {
  business_name: string; number: number; file_name: string; verified_by: string; current: boolean;
};

export async function approvalPDF(sql: DB, access: Access, approvalId: string) {
  const {request, role} = access;
  const [record] = await sql<RecordData[]>`
    select a.id,a.version_id,a.file_id,a.checksum,a.customer_name,a.customer_email,a.statement,a.specs,a.created_at,
      b.name business_name,v.number,f.name file_name,
      case when a.actor_id is null then 'Private email link' else 'Customer account' end verified_by,
      (${["approved","production","ready","delivery","completed"].includes(request.status)}
        and v.number=(select max(number) from artwork_versions where business_id=a.business_id and request_id=a.request_id)) as current
    from approvals a
    join artwork_versions v on v.id=a.version_id
    join businesses b on b.id=a.business_id
    join files f on f.id=a.file_id
    where a.business_id=${request.business_id} and a.request_id=${request.id} and a.id=${approvalId}`;
  if (!record || (role === "production" && !record.current)) fail("Approval unavailable.", 404);
  return renderApproval(request, record);
}

export async function renderApproval(request: Access["request"], record: RecordData) {
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);
  const ink = rgb(.08,.12,.21);
  const violet = rgb(.33,.22,.86);
  const muted = rgb(.34,.39,.48);
  const ref = request.reference;
  pdf.setTitle("Artwork approval · " + ref);
  pdf.setAuthor("Nexus Creatives");

  // Printed text uses WinAnsi. Include the exact, unabridged Unicode fields
  // in an embedded JSON record, including specifications for historical proofs.
  const raw = {request_id: request.id, reference: ref, project: request.title, category: request.category, ...record};
  await pdf.attach(Buffer.from(JSON.stringify(raw,null,2)), "approval.json", {mimeType: "application/json"});
  const charset = new Set(normal.getCharacterSet());
  const ascii = (s: string) => Array.from(s.replace(/\s+/g," "), c => charset.has(c.codePointAt(0)!) ? c : "?").join("");
  const makePage = () => {
    const page = pdf.addPage([595,842]);
    page.drawText("NEXUS  /  CREATIVES", {x:44, y:789, size:10, font:bold, color:violet});
    page.drawText(ascii(ref), {x:415, y:789, size:10, font:mono, color:muted});
    page.drawLine({start:{x:44,y:774},end:{x:550,y:774},thickness:.8,color:rgb(.84,.86,.89)});
    page.drawText("Original UTF-8 record attached as approval.json    /    Verify the current approval before production.", {
      x:44, y:30, size:9, font:normal, color:muted,
    });
    return page;
  };
  let page = makePage();
  let y = 738;
  const ensure = (space: number) => {
    if (y < 48 + space) { page = makePage(); y = 738; }
  };
  const section = (label: string) => {
    ensure(60);
    y -= 11;
    page.drawText(label, {x:44,y,size:12,font:bold,color:violet});
    y -= 21;
  };
  const field = (label:string, value:string, fixed=false) => {
    const font = fixed ? mono : normal;
    const size = fixed ? 9.5 : 10.5;
    ensure(18);
    page.drawText(label,{x:44,y,font:bold,size:10,color:muted});
    let body = ascii(value.trim());
    do {
      ensure(15);
      let n = Math.min(96,body.length);
      while (n>1 && font.widthOfTextAtSize(body.slice(0,n),size)>378) n--;
      const split = body.lastIndexOf(" ", n);
      if (n<body.length && split>0) n = split;
      page.drawText(body.slice(0,n), {x:172,y,font,size,color:ink});
      body = body.slice(n).trimStart();
      y -= 14;
    } while (body);
    y -= 3;
  };
  page.drawText("Artwork approval", {x:44,y,size:24,font:bold,color:ink});
  y -= 23;
  page.drawText(record.current ? "APPROVED AT EXPORT" : "HISTORICAL RECORD   /   DO NOT PRODUCE",
    {x:44,y,font:bold,size:10,color:record.current ? rgb(.04,.47,.29) : rgb(.65,.24,.07)});
  y -= 24;
  field("Studio",record.business_name);
  field("Project",request.title);
  field("Request ID",request.id,true);
  field("Approval ID",record.id,true);
  field("Approved at",new Date(record.created_at).toISOString());
  field("Customer",record.customer_name + "  /  " + record.customer_email);
  field("Identity",record.verified_by);
  field("Confirmation",record.statement);
  section("Approved artwork");
  field("File", "Version " + record.number + "  /  " + record.file_name);
  field("Version ID",record.version_id,true);
  field("File ID",record.file_id,true);
  field("SHA-256",record.checksum,true);
  section("Production specifications");
  field("Product",request.category);
  const s = record.specs;
  field("Original request",s.kind === "artwork" ? "Existing artwork" : "New design");
  field("Quantity",String(s.quantity));
  field("Dimensions",`${s.width ?? "—"} × ${s.height ?? "—"} ${s.unit}`);
  if (s.material) field("Material",s.material);
  if (s.colour) field("Colour",s.colour);
  if (s.printing) field("Printing",s.printing);
  field("Fulfilment",s.fulfilment);
  if (s.address) field("Address",s.address);
  if (s.instructions) field("Instructions",s.instructions);
  const bytes = await pdf.save();
  return new Response(new Uint8Array(bytes), {headers:{
    "Content-Type":"application/pdf", "Cache-Control":"private, no-store",
    "Content-Disposition":`attachment; filename="approval-${record.id}.pdf"`,
  }});
}
