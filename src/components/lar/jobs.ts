import type { BadgeTone } from "./ui";
import { clientPays, formatBRL, hour, relativeDay, todayKey, type Job } from "@/lib/model";

export function statusInfo(job: Job): { tone: BadgeTone; label: string } {
  if (job.status === "paga") return { tone: "paid", label: "Paga" };
  if (job.status === "falta") return { tone: "absence", label: "Falta avisada" };
  if (job.status === "cancelada") return { tone: "absence", label: "Cancelada" };
  if (job.status === "esperando") return { tone: "waiting", label: job.date > todayKey() ? "Confirmar na véspera" : "Falta confirmar" };
  return { tone: "confirmed", label: "Confirmada" };
}

export const isActive = (job: Job) => job.status !== "cancelada" && job.status !== "falta";

export function confirmMessage(job: Job, proFirstName: string): string {
  return `Oi ${job.clientName}! Aqui é a ${proFirstName}. Confirmado: ${relativeDay(job.date).toLowerCase()}, às ${hour(job.start)}. Até lá!`;
}

export function arrivedMessage(job: Job, proFirstName: string): string {
  return `Oi ${job.clientName}! Aqui é a ${proFirstName}, cheguei para a faxina.`;
}

export function chargeMessage(job: Job, proFirstName: string, payload: string): string {
  return `Oi ${job.clientName}! A faxina ficou pronta. O valor é ${formatBRL(clientPays(job))}${job.clientDiscount ? `, já com ${formatBRL(job.clientDiscount)} de desconto do Lustrei` : ""}. Segue o Pix copia e cola:\n\n${payload}\n\nObrigada! ${proFirstName}`;
}

export function nextDateFor(job: Job): number | null {
  if (job.frequency === "Toda semana") return 7;
  if (job.frequency === "A cada 15 dias") return 14;
  return null;
}
