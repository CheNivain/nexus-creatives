import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { localDate, totals, type FinancialDocument } from "@/lib/finance";

const navy = rgb(.08,.1,.2);
const muted = rgb(.36,.4,.48);
const line = rgb(.87,.88,.92);
const accent = rgb(.32,.22,.82);
const amount = (n: number) => n.toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Helvetica uses WinAnsi. Keep unsupported characters from preventing export.
function compatible(value: string, font: PDFFont) {
  const points = new Set(font.getCharacterSet());
  return Array.from(value.replace(/\s+/g, " "), char => points.has(char.codePointAt(0)!) ? char : "?").join("");
}

function wrap(value: string, font: PDFFont, size: number, width: number) {
  const lines: string[] = [];
  let current = "";
  for (const char of compatible(value, font)) {
    if (font.widthOfTextAtSize(current + char, size) > width) {
      const index = current.lastIndexOf(" ");
      const cut = index > 0 ? index + 1 : current.length;
      lines.push(current.slice(0, cut).trim());
      current = current.slice(cut);
    }
    current += char;
  }
  return [...lines, current.trim()];
}

export async function renderStatement(doc: FinancialDocument) {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const quote = doc.ledger === "quotations";
  const title = quote ? "Quotation" : "Invoice";
  pdf.setTitle(title + " " + doc.number);
  let page = pdf.addPage([595, 842]);
  let y = 782;

  function text(value: string, x: number, size = 10, font = regular, color = navy, right = false) {
    const str = compatible(value, font);
    page.drawText(str, { x: right ? x - font.widthOfTextAtSize(str, size) : x, y, size, font, color });
  }
  function rule() {
    page.drawLine({ start: { x: 45, y }, end: { x: 550, y }, color: line, thickness: .7 });
  }
  function paragraph(value: string, size = 10, font = regular, color = navy) {
    for (const row of wrap(value, font, size, 500)) {
      ensure(18);
      text(row, 45, size, font, color);
      y -= size + 5;
    }
  }
  function headings() {
    text("ITEM", 45, 9, bold, muted);
    text("QTY", 330, 9, bold, muted, true);
    text("UNIT PRICE", 435, 9, bold, muted, true);
    text("LINE TOTAL", 550, 9, bold, muted, true);
    y -= 10;
    rule();
    y -= 20;
  }
  function ensure(height: number, items = false) {
    if (y - height >= 55) return;
    page = pdf.addPage([595, 842]);
    y = 782;
    text(title + "  /  " + doc.number, 45, 12, bold, accent);
    y -= 35;
    if (items) headings();
  }

  text(title, 45, 30, bold);
  text(doc.number, 550, 13, bold, accent, true);
  y -= 30;
  text("Issued    " + localDate(doc.created_at), 45, 10, regular, muted);
  text((quote ? "Valid until    " : "Due    ") + localDate(doc.due_date), 550, 10, bold, navy, true);
  y -= 15;
  rule();
  y -= 24;
  paragraph(doc.business, 13, bold);
  paragraph([doc.business_email, doc.phone, doc.address].filter(Boolean).join("   ·   "), 10, regular, muted);
  y -= 12;
  paragraph("BILL TO", 9, bold, accent);
  paragraph([doc.name, doc.company, doc.email].filter(Boolean).join("   ·   "));
  paragraph(doc.request_reference + "   /   " + doc.request_title, 10, regular, muted);
  y -= 26;
  ensure(65);
  headings();
  for (const item of doc.items) {
    const rows = wrap(item.description, regular, 10, 220);
    ensure(rows.length * 15 + 12, true);
    text(item.quantity.toLocaleString("en-LK"), 330, 10, regular, navy, true);
    text(amount(item.unit_price), 435, 10, regular, navy, true);
    text(amount(item.quantity * item.unit_price), 550, 10, bold, navy, true);
    for (const row of rows) {
      text(row, 45);
      y -= 15;
    }
    y -= 9;
  }
  const computed = totals(doc.items, doc.discount, doc.tax);
  ensure(quote ? 110 : 155);
  rule();
  y -= 22;
  function summary(label: string, value: number, emphasize = false) {
    const color = emphasize ? accent : navy;
    text(label, 283, 11, emphasize ? bold : regular, color);
    text("LKR " + amount(value), 550, 11, bold, color, true);
    y -= 21;
  }
  summary("Subtotal", computed.subtotal);
  summary("Discount", -doc.discount || 0);
  summary("Tax (" + doc.tax + "%)", computed.taxAmount);
  summary("Total", computed.total, quote);
  if (!quote) {
    summary("Verified payments", doc.paid);
    summary("Balance due", computed.total - doc.paid, true);
  }
  if (doc.notes) {
    y -= 10;
    ensure(35);
    paragraph("NOTES", 9, bold, accent);
    for (const row of doc.notes.split(/\r?\n/)) paragraph(row);
  }
  const pages = pdf.getPages();
  pages.forEach((current, i) => {
    page = current;
    y = 32;
    text(doc.number + "     ·     All prices in Sri Lankan rupees", 45, 8, regular, muted);
    text(`${i + 1} / ${pages.length}`, 550, 8, regular, muted, true);
  });
  const bytes = await pdf.save();
  const safeNumber = doc.number.replace(/[^\w-]/g, "-");
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="${safeNumber}.pdf"`,
    "Cache-Control": "private, no-store",
  } });
}
