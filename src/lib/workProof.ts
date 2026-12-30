// Comprovante de trabalho: totais das faxinas pagas, em PDF, com código para quem recebe conferir.
import QRCode from "qrcode";
import { errorMessage } from "./market";
import { formatBRL, getPublicLink } from "./model";
import { fit, PAGE, Pdf, wrap, type Rgb } from "./pdf";
import { supabase } from "./supabase";

type Row = Record<string, unknown>;
const str = (value: unknown): string => (typeof value === "string" ? value : "");

export interface ProofMonth {
  month: string;
  appCount: number;
  appTotal: number;
  ownCount: number;
  ownTotal: number;
}
export interface ProofSummary {
  name: string;
  city: string;
  since: string;
  from: string;
  to: string;
  createdAt: string;
  appCount: number;
  appTotal: number;
  ownCount: number;
  ownTotal: number;
  months: ProofMonth[];
}
export interface WorkProof extends ProofSummary {
  code: string;
  jobs: { date: string; service: string; neighborhood: string; value: number; app: boolean }[];
}

const summary = (row: Row): ProofSummary => ({
  name: str(row.name),
  city: str(row.city),
  since: str(row.since),
  from: str(row.from),
  to: str(row.to),
  createdAt: str(row.created_at),
  appCount: Number(row.app_count ?? 0),
  appTotal: Number(row.app_total ?? 0),
  ownCount: Number(row.own_count ?? 0),
  ownTotal: Number(row.own_total ?? 0),
  months: (Array.isArray(row.months) ? (row.months as Row[]) : []).map((item) => ({
    month: str(item.month),
    appCount: Number(item.app_count ?? 0),
    appTotal: Number(item.app_total ?? 0),
    ownCount: Number(item.own_count ?? 0),
    ownTotal: Number(item.own_total ?? 0),
  })),
});

export async function makeProof(months: number): Promise<{ ok: true; proof: WorkProof } | { ok: false; error: string }> {
  if (!supabase) return { ok: false, error: "Sem conexão agora." };
  const { data, error } = await supabase.rpc("work_proof_make", { p_months: months });
  if (error || !data) return { ok: false, error: errorMessage(error?.message) };
  const row = data as Row;
  return {
    ok: true,
    proof: {
      ...summary(row),
      code: str(row.code),
      jobs: (Array.isArray(row.jobs) ? (row.jobs as Row[]) : []).map((job) => ({ date: str(job.date), service: str(job.service), neighborhood: str(job.neighborhood), value: Number(job.value ?? 0), app: job.app === true })),
    },
  };
}

/** null: código que não existe ou venceu. "erro": sem internet. */
export async function getProof(code: string): Promise<ProofSummary | null | "erro"> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("work_proof_page", { p_code: code });
  if (error) return "erro";
  return data ? summary(data as Row) : null;
}

export const showCode = (code: string): string => code.replace(/(.{4})(?=.)/g, "$1-");
export const dateText = (key: string): string => key.slice(0, 10).split("-").reverse().join("/");
export const monthText = (key: string): string => {
  const text = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(new Date(`${key}-15T12:00:00`));
  return text.charAt(0).toUpperCase() + text.slice(1);
};
export const countText = (count: number): string => `${count} ${count === 1 ? "faxina" : "faxinas"}`;

/** O que este papel é e o que não é. Igual no PDF e na página de conferência. */
export const PROOF_NOTES = [
  "Mostra as faxinas que a diarista marcou como pagas no Lustrei. O valor é o preço de cada faxina, antes da taxa do Lustrei. Nas clientes que ela mesma anotou, o pagamento é direto, e o Lustrei não confere.",
  "As faxinas anotadas pela própria diarista são de clientes dela, combinadas fora do Lustrei.",
  "A diarista trabalha por conta própria. Este papel não é holerite, recibo, nota fiscal nem declaração de imposto.",
];

const TEAL: Rgb = [13, 122, 114];
const PALE: Rgb = [231, 246, 243];
const LINE: Rgb = [214, 228, 226];
const INK: Rgb = [20, 45, 45];
const MUTED: Rgb = [84, 104, 104];
const WHITE: Rgb = [255, 255, 255];

export function proofPdf(proof: WorkProof, cpf: string): Blob {
  const pdf = new Pdf();
  const left = 48;
  const right = PAGE.width - 48;
  const link = getPublicLink(`comprovante/${proof.code}`);
  const created = new Date(proof.createdAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

  pdf.rect(0, 0, PAGE.width, 74, TEAL);
  pdf.text("Lustrei", left, 45, { size: 24, bold: true, color: WHITE });
  pdf.text("Comprovante de trabalho", right, 44, { size: 15, bold: true, color: WHITE, align: "right" });

  let y = 106;
  for (const line of wrap(proof.name, 380, 19, true).slice(0, 2)) {
    pdf.text(line, left, y, { size: 19, bold: true });
    y += 23;
  }
  if (cpf) {
    pdf.text(`CPF ${cpf}`, left, y, { size: 11 });
    y += 16;
  }
  pdf.text(`Diarista em ${proof.city || "São Paulo"} · no Lustrei desde ${dateText(proof.since)}`, left, y, { size: 11, color: MUTED });
  y += 16;
  pdf.text(`Período: ${dateText(proof.from)} a ${dateText(proof.to)} · feito em ${created}`, left, y, { size: 11, color: MUTED });

  // Código para conferir, no canto.
  const qr = QRCode.create(link, { errorCorrectionLevel: "M" }).modules;
  const cell = 78 / qr.size;
  for (let row = 0; row < qr.size; row += 1) {
    for (let col = 0; col < qr.size; col += 1) if (qr.get(row, col)) pdf.rect(right - 78 + col * cell, 90 + row * cell, cell + 0.15, cell + 0.15, INK);
  }

  y = Math.max(y + 22, 184);
  const half = (right - left - 12) / 2;
  const box = (x: number, label: string, count: number, total: number) => {
    pdf.rect(x, y, half, 64, PALE);
    pdf.text(label, x + 14, y + 20, { size: 10, color: MUTED });
    pdf.text(formatBRL(total), x + 14, y + 43, { size: 18, bold: true });
    pdf.text(countText(count), x + half - 14, y + 43, { size: 11, align: "right" });
  };
  box(left, "Pedidas por clientes no Lustrei", proof.appCount, proof.appTotal);
  box(left + half + 12, "Anotadas pela própria diarista", proof.ownCount, proof.ownTotal);
  y += 92;

  const table = (title: string, heads: string[], xs: number[]) => {
    pdf.text(title, left, y, { size: 13, bold: true });
    y += 10;
    pdf.rect(left, y, right - left, 20, TEAL);
    heads.forEach((head, index) => pdf.text(head, xs[index]!, y + 14, { size: 9.5, bold: true, color: WHITE, align: index === 0 || (heads.length === 5 && index < 4) ? "left" : "right" }));
    y += 20;
  };
  const room = (needed: number, again: () => void) => {
    if (y + needed <= PAGE.height - 60) return;
    pdf.addPage();
    y = 56;
    again();
  };

  const monthColumns = [left + 10, 340, 440, right - 10];
  const monthHead = () => table("Por mês", ["Mês", "Pelo Lustrei", "Anotadas", "Total"], monthColumns);
  monthHead();
  for (const item of proof.months) {
    room(20, monthHead);
    pdf.text(monthText(item.month), monthColumns[0]!, y + 14, { size: 10 });
    pdf.text(formatBRL(item.appTotal), monthColumns[1]!, y + 14, { size: 10, align: "right" });
    pdf.text(formatBRL(item.ownTotal), monthColumns[2]!, y + 14, { size: 10, align: "right" });
    pdf.text(formatBRL(item.appTotal + item.ownTotal), monthColumns[3]!, y + 14, { size: 10, bold: true, align: "right" });
    y += 20;
    pdf.rect(left, y, right - left, 0.7, LINE);
  }
  room(26, monthHead);
  pdf.text(`Total do período (${countText(proof.appCount + proof.ownCount)})`, left + 10, y + 17, { size: 11, bold: true });
  pdf.text(formatBRL(proof.appTotal + proof.ownTotal), right - 10, y + 17, { size: 11, bold: true, align: "right" });
  y += 44;

  const notes = PROOF_NOTES.flatMap((note) => wrap(note, right - left - 28, 9.5));
  room(notes.length * 13 + 62, () => undefined);
  pdf.rect(left, y, right - left, notes.length * 13 + 50, PALE);
  y += 19;
  for (const line of notes) {
    pdf.text(line, left + 14, y, { size: 9.5 });
    y += 13;
  }
  y += 5;
  pdf.text(`Para conferir: ${link.replace(/^https?:\/\//, "")}`, left + 14, y, { size: 9.5, bold: true });
  pdf.text("Ou aponte a câmera do celular para o código no alto. Vale por 90 dias.", left + 14, y + 13, { size: 9.5 });
  y += 58;

  const columns = [left + 10, 118, 290, 400, right - 10];
  const jobHead = () => table("Faxinas do período", ["Dia", "Serviço", "Bairro", "Origem", "Valor"], columns);
  room(60, () => undefined);
  jobHead();
  for (const job of proof.jobs) {
    room(18, jobHead);
    pdf.text(dateText(job.date), columns[0]!, y + 12.5, { size: 9.5 });
    pdf.text(fit(job.service, 162, 9.5), columns[1]!, y + 12.5, { size: 9.5 });
    pdf.text(fit(job.neighborhood, 102, 9.5), columns[2]!, y + 12.5, { size: 9.5 });
    pdf.text(job.app ? "Lustrei" : "Anotada", columns[3]!, y + 12.5, { size: 9.5 });
    pdf.text(formatBRL(job.value), columns[4]!, y + 12.5, { size: 9.5, align: "right" });
    y += 18;
    pdf.rect(left, y, right - left, 0.5, LINE);
  }

  pdf.eachPage((page, total) => {
    pdf.text(`Código ${showCode(proof.code)}`, left, PAGE.height - 30, { size: 9, color: MUTED });
    pdf.text(`Página ${page} de ${total}`, right, PAGE.height - 30, { size: 9, color: MUTED, align: "right" });
  });
  return pdf.build(`Comprovante de trabalho - ${proof.name}`);
}
