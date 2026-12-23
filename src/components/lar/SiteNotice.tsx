// Faixa de aviso publicada no painel (feriado, mudança de regra, instabilidade).
import { Megaphone } from "lucide-react";
import { useEffect, useState } from "react";
import { liveEnabled, supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

const cache: Partial<Record<"clientes" | "diaristas", Promise<string>>> = {};

function loadNotice(audience: "clientes" | "diaristas"): Promise<string> {
  if (!liveEnabled || !supabase) return Promise.resolve("");
  cache[audience] ??= Promise.resolve(
    supabase
      .from("site_notices")
      .select("text")
      .eq("audience", audience)
      .maybeSingle()
      .then(({ data }) => ((data as { text?: string } | null)?.text ?? "").trim()),
  );
  return cache[audience]!;
}

export function SiteNotice({ audience, className }: { audience: "clientes" | "diaristas"; className?: string }) {
  const [text, setText] = useState("");
  useEffect(() => {
    void loadNotice(audience).then(setText);
  }, [audience]);
  if (!text) return null;
  return (
    <p role="status" className={cn("flex items-start gap-2 rounded-2xl bg-sol px-4 py-3 text-[16px] font-extrabold leading-snug text-night", className)}>
      <Megaphone className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      {text}
    </p>
  );
}
