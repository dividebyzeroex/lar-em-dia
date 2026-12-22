import { formatBRLShort, type FeedItem } from "./model";

/** Quanto tempo falta para o pedido fechar, em palavras. */
export function closesIn(expiresAt: string): string {
  const minutes = Math.round((new Date(expiresAt).getTime() - Date.now()) / 60000);
  if (minutes <= 0) return "encerrando";
  if (minutes < 60) return `encerra em ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `encerra em ${hours} h`;
}

export function bidLabel(item: FeedItem): { text: string; tone: "new" | "waiting" | "confirmed" | "absence" | "verified" } {
  if (item.mine?.status === "aceito") return { text: "VOCÊ GANHOU", tone: "confirmed" };
  if (item.mine?.status === "perdeu") return { text: "ESCOLHEU OUTRA", tone: "absence" };
  if (item.status === "cancelado") return { text: "CANCELADO", tone: "absence" };
  if (item.status !== "aberto") return { text: "FECHADO", tone: "absence" };
  if (item.mine?.status === "ativo") return { text: `VOCÊ ENVIOU ${formatBRLShort(item.mine.price)}`, tone: "verified" };
  return { text: "ABERTO", tone: "new" };
}

// ---------- Solicitações que a diarista recusou (ficam só neste aparelho) ----------

const DECLINED_KEY = "lustrei-recusadas";

export function declinedIds(): Set<string> {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(DECLINED_KEY) ?? "[]") as unknown;
    return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

export function setDeclined(id: string, declined: boolean): void {
  const ids = declinedIds();
  if (declined) ids.add(id);
  else ids.delete(id);
  window.localStorage.setItem(DECLINED_KEY, JSON.stringify([...ids].slice(-200)));
  window.dispatchEvent(new Event("lustrei-recusadas"));
}

/** Pedido aberto, sem resposta dela e que ela não recusou. */
export function awaitingAnswer(item: FeedItem, declined: Set<string>): boolean {
  return item.status === "aberto" && !item.mine && !declined.has(item.id);
}
