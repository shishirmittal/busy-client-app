// PDFs made on the phone (ledger, quotation): drawn from HTML, then the phone's share sheet opens so the
// person can save it to Files / Downloads, Drive, or send it on WhatsApp.
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { allowTrip } from "./lock";

export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch] as string));
export const PDF_CSS = `
  @page { size: A4; margin: 14mm 12mm; }
  * { box-sizing: border-box; }
  body { font-family: Helvetica, Arial, sans-serif; color: #111; font-size: 10.5pt; }
  .top { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1.5pt solid #111; padding-bottom: 8pt; }
  .shop { font-size: 15pt; font-weight: 800; } .kind { font-size: 12pt; font-weight: 800; letter-spacing: 1pt; text-transform: uppercase; }
  .muted { color: #555; } .box { margin-top: 10pt; display: flex; justify-content: space-between; gap: 12pt; }
  table { width: 100%; border-collapse: collapse; margin-top: 10pt; }
  th { text-align: left; font-size: 8.5pt; text-transform: uppercase; letter-spacing: .5pt; color: #444; border-bottom: 1pt solid #111; padding: 5pt 4pt; }
  td { padding: 5pt 4pt; border-bottom: .5pt solid #ccc; vertical-align: top; }
  .r { text-align: right; white-space: nowrap; } .b { font-weight: 800; }
  tr.tot td { border-top: 1.2pt solid #111; border-bottom: none; font-weight: 800; }
  .foot { margin-top: 14pt; font-size: 9pt; color: #555; }
`;
export async function sharePdf(html: string, title: string) {
  const { uri } = await Print.printToFileAsync({ html, base64: false });
  allowTrip(10);
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: title, UTI: "com.adobe.pdf" });
  return uri;
}
