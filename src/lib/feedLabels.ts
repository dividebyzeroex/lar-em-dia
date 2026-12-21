import { formatBRLShort, type FeedItem } from "./model";

/** Quanto tempo falta para o pedido fechar, em palavras. */
export function closesIn(expiresAt: string): string {
  const minutes = Math.round((new Date(expiresAt).getTime() - Date.now()) / 60000);
  if (minutes <= 0) return "fechando";
  if (minutes < 60) return `fecha em ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `fecha em ${hours} h`;
}

export function bidLabel(item: FeedItem): { text: string; tone: "new" | "waiting" | "confirmed" | "absence" | "verified" } {
  if (item.mine?.status === "aceito") return { text: "VOCÊ GANHOU", tone: "confirmed" };
  if (item.mine?.status === "perdeu") return { text: "ESCOLHEU OUTRA", tone: "absence" };
  if (item.status === "cancelado") return { text: "CANCELADO", tone: "absence" };
  if (item.status !== "aberto") return { text: "FECHADO", tone: "absence" };
  if (item.mine?.status === "ativo") return { text: `SEU LANCE ${formatBRLShort(item.mine.price)}`, tone: "verified" };
  return { text: "ABERTO", tone: "new" };
}
