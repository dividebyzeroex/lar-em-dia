import { Boxes, Brush, ChefHat, CookingPot, Hammer, KeyRound, PartyPopper, Shirt, Sparkles, Truck, type LucideIcon } from "lucide-react";
import type { ServiceIconName } from "@/lib/model";
import { cn } from "@/lib/utils";

const ICONS: Record<ServiceIconName, LucideIcon> = {
  sparkles: Sparkles,
  brush: Brush,
  hammer: Hammer,
  shirt: Shirt,
  chef: ChefHat,
  truck: Truck,
  pot: CookingPot,
  boxes: Boxes,
  party: PartyPopper,
  key: KeyRound,
};

const TONES: Record<ServiceIconName, string> = {
  sparkles: "bg-brand-pale text-brand",
  brush: "bg-manga-tint text-warning",
  hammer: "bg-sol-tint text-warning",
  shirt: "bg-goiaba-tint text-goiaba-dark",
  chef: "bg-success-bg text-success",
  truck: "bg-brand-pale text-brand-deep",
  pot: "bg-manga-tint text-warning",
  boxes: "bg-sol-tint text-warning",
  party: "bg-goiaba-tint text-goiaba-dark",
  key: "bg-brand-pale text-brand",
};

export function ServiceIcon({ icon, muted = false, className }: { icon: ServiceIconName; muted?: boolean; className?: string }) {
  const Icon = ICONS[icon] ?? Sparkles;
  return (
    <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-full transition-colors", muted ? "bg-disabled text-stone" : TONES[icon], className)}>
      <Icon className="size-6" strokeWidth={2} aria-hidden="true" />
    </span>
  );
}
