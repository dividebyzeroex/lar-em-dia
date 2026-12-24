// Os dois botões que a diarista mais usa no dia: chegar na casa e falar com a cliente.
import { MessageCircle, Navigation } from "lucide-react";
import { Button } from "@/components/lar/ui";
import { firstName, openExternal, whatsappLink, type Job } from "@/lib/model";
import { cn } from "@/lib/utils";

export function JobShortcuts({ job, proName, className }: { job: Job; proName: string; className?: string }) {
  const place = [job.address, job.neighborhood].filter(Boolean).join(", ");
  if (!place && !job.clientPhone) return null;
  const both = Boolean(place && job.clientPhone);
  return (
    <div className={cn("grid gap-3", both && "grid-cols-2", className)}>
      {place ? (
        <Button variant="secondary" className="px-2 text-[17px] text-foreground" icon={<Navigation className="size-5 shrink-0 text-primary" aria-hidden="true" />} onClick={() => openExternal(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`)}>
          Ver mapa
        </Button>
      ) : null}
      {job.clientPhone ? (
        <Button
          variant="secondary"
          className="px-2 text-[17px] text-foreground"
          icon={<MessageCircle className="size-5 shrink-0 text-success" aria-hidden="true" />}
          onClick={() => openExternal(whatsappLink(job.clientPhone, `Oi ${firstName(job.clientName)}! Aqui é a ${proName}.`))}
        >
          WhatsApp
        </Button>
      ) : null}
    </div>
  );
}
