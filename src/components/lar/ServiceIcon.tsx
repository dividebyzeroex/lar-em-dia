import { Boxes, Brush, ChefHat, CookingPot, Dog, Drill, Droplets, Gem, Hammer, KeyRound, PaintRoller, PartyPopper, PlugZap, Shirt, Sofa, Sparkles, Sprout, Truck, Wrench, type LucideIcon } from "lucide-react";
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
  drill: Drill,
  sprout: Sprout,
  roller: PaintRoller,
  plug: PlugZap,
  droplets: Droplets,
  wrench: Wrench,
  sofa: Sofa,
  dog: Dog,
  gem: Gem,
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
  drill: "bg-sol-tint text-warning",
  sprout: "bg-success-bg text-success",
  roller: "bg-goiaba-tint text-goiaba-dark",
  plug: "bg-sol-tint text-warning",
  droplets: "bg-brand-pale text-brand",
  wrench: "bg-manga-tint text-warning",
  sofa: "bg-goiaba-tint text-goiaba-dark",
  dog: "bg-manga-tint text-warning",
  gem: "bg-brand-pale text-brand-deep",
};

export function ServiceIcon({ icon, muted = false, className }: { icon: ServiceIconName; muted?: boolean; className?: string }) {
  const Icon = ICONS[icon] ?? Sparkles;
  return (
    <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-full transition-colors", muted ? "bg-disabled text-stone" : TONES[icon], className)}>
      <Icon className="size-6" strokeWidth={2} aria-hidden="true" />
    </span>
  );
}
