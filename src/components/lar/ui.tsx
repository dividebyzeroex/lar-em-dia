import { createPortal } from "react-dom";
import { Check, Copy, Loader2, Star, Volume2, VolumeX, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export type ButtonVariant = "primary" | "success" | "secondary" | "danger" | "manga" | "ghost";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  icon?: ReactNode;
  sending?: boolean;
  client?: boolean;
  full?: boolean;
}

export function Button({
  variant = "primary",
  icon,
  sending = false,
  client = false,
  full = true,
  className,
  children,
  disabled,
  type = "button",
  ...props
}: ButtonProps) {
  const variants: Record<ButtonVariant, string> = {
    primary: "bg-primary text-primary-foreground shadow-[0_4px_0_var(--turquesa-escura)]",
    success: "bg-success text-primary-foreground shadow-[0_4px_0_var(--confirmado-escuro)]",
    secondary: "border-2 border-mist bg-card text-foreground shadow-[0_2px_0_var(--nevoa)]",
    danger: "border-2 border-error bg-card text-error",
    manga: "bg-manga text-night shadow-[0_4px_0_var(--manga-escura)]",
    ghost: "bg-transparent text-primary",
  };
  return (
    <button
      type={type}
      disabled={disabled || sending}
      aria-busy={sending}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-[18px] px-5 font-extrabold transition duration-150 active:translate-y-[2px] active:scale-[0.97] active:shadow-none disabled:bg-mist disabled:text-stone disabled:shadow-none",
        client ? "min-h-12 text-[16px]" : "min-h-14 text-[18px]",
        full ? "w-full" : "w-auto",
        variants[variant],
        className,
      )}
      {...props}
    >
      {sending ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : icon}
      <span>{sending ? "Enviando…" : children}</span>
    </button>
  );
}

export function SampleBadge({ dark = false }: { dark?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-3 py-1 text-[14px] font-extrabold",
        dark ? "bg-night/40 text-sol" : "bg-sol-tint text-warning",
      )}
    >
      Dados de exemplo
    </span>
  );
}

export function BrandName({ compact = false }: { compact?: boolean }) {
  return (
    <span className={cn("font-display font-extrabold tracking-tight", compact ? "text-[22px]" : "text-[32px]")}>
      Lustrei
    </span>
  );
}

export type BadgeTone = "confirmed" | "waiting" | "absence" | "new" | "verified" | "paid";

export function Badge({ tone, children, client = false }: { tone: BadgeTone; children: ReactNode; client?: boolean }) {
  const tones: Record<BadgeTone, string> = {
    confirmed: "bg-success-bg text-success",
    waiting: "bg-warning-bg text-warning",
    absence: "bg-error-bg text-error-deep",
    new: "bg-manga text-night",
    verified: "bg-brand-pale text-brand-deep",
    paid: "bg-success-bg text-success-deep",
  };
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center whitespace-nowrap rounded-xl px-3 py-1 font-extrabold leading-5",
        client ? "text-[15px]" : "text-[17px]",
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}

export type ChipTone = "turquoise" | "green" | "sol" | "manga" | "red";

export function IconChip({
  icon: Icon,
  label,
  tone = "turquoise",
  vertical = false,
  className,
}: {
  icon: LucideIcon;
  label: string;
  tone?: ChipTone;
  vertical?: boolean;
  className?: string;
}) {
  const tones: Record<ChipTone, string> = {
    turquoise: "bg-brand-pale text-brand",
    green: "bg-success-bg text-success",
    sol: "bg-sol-tint text-warning",
    manga: "bg-manga-tint text-warning",
    red: "bg-error-bg text-error-deep",
  };
  return (
    <span className={cn("inline-flex items-center gap-3", vertical && "flex-col gap-2 text-center", className)}>
      <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-full", tones[tone])}>
        <Icon className="size-7" strokeWidth={2} aria-hidden="true" />
      </span>
      <span className="font-bold">{label}</span>
    </span>
  );
}

export function Avatar({
  initial,
  name,
  size = "md",
  verified = false,
  recommended = false,
  tone = "manga",
  photo = null,
}: {
  initial: string;
  name: string;
  /** Foto de perfil. Sem ela, ou se não abrir, fica a inicial. */
  photo?: string | null | undefined;
  size?: "sm" | "md" | "lg";
  verified?: boolean;
  recommended?: boolean;
  tone?: "manga" | "turquoise" | "goiaba";
}) {
  const sizes = { sm: "size-12 text-[22px]", md: "size-16 text-[28px]", lg: "size-24 text-[38px]" };
  const tones = {
    manga: "bg-manga-tint text-warning",
    turquoise: "bg-brand-pale text-brand-deep",
    goiaba: "bg-goiaba-tint text-goiaba-dark",
  };
  const [broken, setBroken] = useState<string | null>(null);
  const shown = photo && photo !== broken ? photo : null;
  return (
    <span
      role="img"
      aria-label={shown ? `Foto de ${name}` : `Inicial de ${name}`}
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-full font-display font-extrabold",
        sizes[size],
        tones[tone],
        verified && "ring-4 ring-brand-light",
        recommended && "ring-4 ring-sol",
      )}
    >
      {shown ? <img src={shown} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBroken(shown)} className="size-full object-cover" /> : initial}
    </span>
  );
}

/** Lê a tela em voz alta. Com target, lê só aquele pedaço. */
export function SpeechButton({ target: selector, quiet = false }: { target?: string; quiet?: boolean } = {}) {
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    return () => window.speechSynthesis?.cancel();
  }, []);

  const toggle = () => {
    if (!("speechSynthesis" in window)) {
      toast.error("Este celular não consegue ler em voz alta.");
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const target = (selector ? document.querySelector<HTMLElement>(selector) : null) ?? document.querySelector<HTMLElement>("[data-speech]") ?? document.querySelector<HTMLElement>("main");
    // innerText lê só o que está à vista e separa os botões, para a voz não emendar um no outro.
    // De cada campo de escolha, lê só o que está escolhido: senão a voz recita a lista inteira de bairros.
    let seen = target?.innerText ?? "";
    target?.querySelectorAll("select").forEach((field) => {
      const options = field.innerText;
      if (options.trim()) seen = seen.replace(options, () => (getComputedStyle(field).opacity === "0" ? "" : (field.selectedOptions[0]?.text ?? "")));
    });
    const text = seen.replace(/([.!?:])?\s*\n\s*/g, (_, mark: string | undefined) => `${mark ?? "."} `).replace(/\s+/g, " ").trim();
    if (!text) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "pt-BR";
    utterance.rate = 0.95;
    const voice = window.speechSynthesis.getVoices().find((item) => item.lang.toLowerCase().startsWith("pt"));
    if (voice) utterance.voice = voice;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setSpeaking(true);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={speaking ? "Parar leitura desta tela" : "Ouvir esta tela"}
      className={cn("inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full px-4 text-[17px] font-extrabold transition active:scale-[0.97]", quiet ? "border-2 border-primary-foreground/45 text-primary-foreground" : "bg-sol text-night shadow-[0_3px_0_var(--dourado)]")}
    >
      {speaking ? <VolumeX className="size-5" aria-hidden="true" /> : <Volume2 className="size-5" aria-hidden="true" />}
      {speaking ? "Parar" : "Ouvir"}
    </button>
  );
}

export function CopyButton({ value, label = "Copiar", client = true }: { value: string; label?: string; client?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success("Copiado. Agora é só colar.");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Não conseguimos copiar. Segure o dedo no código para copiar.");
    }
  };
  return (
    <Button
      variant="secondary"
      client={client}
      icon={copied ? <Check className="size-5" aria-hidden="true" /> : <Copy className="size-5" aria-hidden="true" />}
      onClick={copy}
    >
      {copied ? "Copiado" : label}
    </Button>
  );
}

export function Stars({
  value,
  onChange,
  client = false,
}: {
  value: number;
  onChange?: (value: number) => void;
  client?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2" aria-label={`${value} estrelas`}>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((star) => {
          const active = star <= value;
          const content = (
            <Star
              className={cn(client ? "size-9" : "size-6", active ? "fill-sol text-gold" : "text-mist")}
              strokeWidth={2}
              aria-hidden="true"
            />
          );
          return onChange ? (
            <button
              key={star}
              type="button"
              aria-label={`${star} ${star === 1 ? "estrela" : "estrelas"}`}
              onClick={() => onChange(star)}
              className="flex min-h-12 min-w-11 items-center justify-center rounded-xl bg-warm-bg transition active:scale-[0.9]"
            >
              {content}
            </button>
          ) : (
            <span key={star}>{content}</span>
          );
        })}
      </div>
      {value > 0 ? (
        <span className={cn("font-extrabold text-warning", client ? "text-[15px]" : "text-[17px]")}>
          {value} {value === 1 ? "estrela" : "estrelas"}
        </span>
      ) : null}
    </div>
  );
}

export function Field({
  label,
  hint,
  note,
  error,
  children,
}: {
  label: string;
  /** Aviso, em destaque. */
  hint?: string | undefined;
  /** Explicação curta, discreta. */
  note?: string | undefined;
  error?: string | undefined;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-2 text-[17px] font-bold text-foreground">
      <span>{label}</span>
      {children}
      {error ? <span className="text-[17px] font-bold text-error">{error}</span> : null}
      {note && !error ? <span className="text-[15px] font-bold text-stone">{note}</span> : null}
      {hint && !error ? <span className="text-[17px] font-bold text-warning">{hint}</span> : null}
    </label>
  );
}

export const inputClass =
  "min-h-14 w-full rounded-2xl border-2 border-mist bg-card px-4 text-[18px] font-normal text-foreground placeholder:text-stone focus:border-primary focus:outline-none";

export function WarningBox({ children }: { children: ReactNode }) {
  return <div className="rounded-[20px] bg-warning-bg p-4 text-[17px] font-bold leading-6 text-warning">{children}</div>;
}

export function Sheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;
  // Abre no fim da página, por cima da barra de abas e de qualquer animação da tela.
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Fechar" className="sheet-backdrop absolute inset-0 bg-night/45" onClick={onClose} />
      <div className="pointer-events-none relative flex w-full max-w-[430px] flex-col justify-end">
        <div className="sheet-panel pointer-events-auto max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-[28px] bg-card px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-float">
          <span className="mx-auto mb-3 block h-1.5 w-12 rounded-full bg-mist" aria-hidden="true" />
          <h2 className="mb-4 font-display text-[26px] font-extrabold leading-tight">{title}</h2>
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function StatPill({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-1 flex-col items-center rounded-2xl bg-white/15 px-2 py-3 text-center">
      <span className="font-display text-[26px] font-extrabold leading-none">{value}</span>
      <span className="mt-1 text-[15px] font-bold text-brand-soft">{label}</span>
    </div>
  );
}
