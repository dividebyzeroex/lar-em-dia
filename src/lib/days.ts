/** Horários que ainda dão tempo hoje, em São Paulo: a diarista precisa de uma hora e pouco para se organizar. */
export function timesToday(): string[] {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date()).split(":").map(Number);
  const first = Math.max(7, Math.ceil(((h ?? 0) * 60 + (m ?? 0) + 75) / 60));
  return Array.from({ length: Math.max(0, 16 - first) }, (_, index) => `${String(first + index).padStart(2, "0")}:00`);
}
