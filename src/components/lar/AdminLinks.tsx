// Painel: link de divulgação com o nome do canal.
import { Link2 } from "lucide-react";
import { useState } from "react";
import { CopyButton, Field, inputClass } from "@/components/lar/ui";
import { cleanOrigin, originLink } from "@/lib/origin";

const DESTINOS = [
  { path: "/", label: "Página inicial" },
  { path: "/pedir", label: "Pedir faxina (clientes)" },
  { path: "/sou-diarista", label: "Página para diaristas" },
  { path: "/comecar", label: "Criar conta (diaristas)" },
  { path: "/entrar", label: "Entrar (diaristas)" },
] as const;

const SUGESTOES = ["grupo-diaristas", "encontro-igreja", "instagram", "tiktok", "google", "meta-anuncio", "condominio", "imobiliaria", "grupo-bairro"];

export function LinkBuilder() {
  const [path, setPath] = useState<string>("/entrar");
  const [name, setName] = useState("");
  const origin = cleanOrigin(name);
  const link = origin ? originLink(path, origin) : "";

  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">
        <Link2 className="size-6 text-primary" aria-hidden="true" /> Criar link de divulgação
      </h2>
      <p className="text-[16px] text-stone">
        Use um link diferente em cada lugar onde divulgar. Quem abrir o link fica marcado com aquele canal por 30 dias, e o cadastro ou o pedido aparece em "De onde vieram".
      </p>
      <div className="card-lar flex flex-col gap-4 p-5">
        <Field label="Para onde o link leva">
          <select className={inputClass} value={path} onChange={(event) => setPath(event.target.value)}>
            {DESTINOS.map((item) => (
              <option key={item.path} value={item.path}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Nome do canal" hint={name && !origin ? "Use letras e números." : undefined}>
          <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: grupo-diaristas-zona-sul" maxLength={60} />
        </Field>
        <div className="flex flex-wrap gap-2">
          {SUGESTOES.map((item) => (
            <button key={item} type="button" onClick={() => setName(item)} className="min-h-11 rounded-[16px] border-2 border-mist bg-card px-3 text-[15px] font-bold">
              {item}
            </button>
          ))}
        </div>
        {link ? (
          <div className="flex flex-col gap-2 rounded-2xl bg-sol-tint p-4">
            <span className="break-all text-[17px] font-bold">{link}</span>
            <CopyButton value={link} label="Copiar link" client={false} />
          </div>
        ) : null}
      </div>
    </section>
  );
}
