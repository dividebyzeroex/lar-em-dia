import { addDays, fromKey, toKey, type Client, type Job, type Review } from "@/lib/model";

export function jobsOf(client: Client, jobs: Job[]): Job[] {
  return jobs.filter((job) => job.clientId === client.id || (!job.clientId && job.clientName.toLowerCase() === client.name.toLowerCase()));
}

function weekStart(key: string): string {
  const date = fromKey(key);
  return addDays(toKey(date), -date.getDay());
}

/** Mais de 2 dias por semana na mesma casa pode virar vínculo de emprego (LC 150/2015). */
export function maxDaysPerWeek(clientJobs: Job[]): number {
  const weeks = new Map<string, Set<string>>();
  for (const job of clientJobs) {
    if (job.status === "cancelada" || job.status === "falta") continue;
    const week = weekStart(job.date);
    const set = weeks.get(week) ?? new Set<string>();
    set.add(job.date);
    weeks.set(week, set);
  }
  return Math.max(0, ...[...weeks.values()].map((set) => set.size));
}

export function bondWarning(client: Client, clientJobs: Job[]): string | null {
  const max = maxDaysPerWeek(clientJobs);
  if (max >= 3) return `A casa de ${client.name} já teve 3 dias ou mais na mesma semana. Isso pode caracterizar vínculo de empregada doméstica.`;
  if (max === 2) return `A casa de ${client.name} já tem 2 dias por semana. Um terceiro dia pode virar vínculo de empregada doméstica.`;
  return null;
}

export function clientRating(client: Client, reviews: Review[]): string {
  const mine = reviews.filter((review) => review.name.toLowerCase() === client.name.toLowerCase());
  if (mine.length === 0) return "Novo";
  return (mine.reduce((sum, review) => sum + review.rating, 0) / mine.length).toFixed(1).replace(".", ",");
}

const TONES = ["manga", "turquoise", "goiaba"] as const;
export function toneFor(name: string): (typeof TONES)[number] {
  let sum = 0;
  for (const char of name) sum += char.charCodeAt(0);
  return TONES[sum % TONES.length]!;
}
