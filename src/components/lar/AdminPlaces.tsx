// Painel: bairros de cada cidade (lista usada no cadastro da diarista e no pedido da cliente).
import { Check, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { adminCall } from "@/lib/admin";
import { AnyCityPicker } from "./PlaceFields";

const input = "min-h-12 w-full rounded-2xl border-2 border-mist bg-card px-3 text-[17px] focus:border-primary focus:outline-none";
const smallButton = "flex min-h-11 items-center gap-1 rounded-full border-2 px-4 text-[15px] font-extrabold";

interface HoodRow {
  id: string;
  name: string;
  region: string;
  aliases: string[];
  status: "ok" | "sugerido";
  suggested_by: string | null;
  used: number;
}

const splitAliases = (text: string): string[] =>
  text
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

function HoodEditor({
  city,
  row,
  regions,
  onDone,
}: {
  city: string;
  row: HoodRow | null;
  regions: string[];
  onDone: (changed: boolean) => void;
}) {
  const [name, setName] = useState(row?.name ?? "");
  const [region, setRegion] = useState(row?.region || regions[0] || "");
  const [aliases, setAliases] = useState((row?.aliases ?? []).join(", "));
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (name.trim().length < 2) return toast.error("Escreva o nome do bairro.");
    setSaving(true);
    const result = await adminCall("admin_save_neighborhood", {
      p_id: row?.id ?? null,
      p_city: city,
      p_name: name.trim(),
      p_region: region.trim(),
      p_aliases: splitAliases(aliases),
    });
    setSaving(false);
    if (result.error) return toast.error(result.error);
    toast.success(row ? "Bairro salvo." : "Bairro incluído.");
    onDone(true);
  };
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-brand-pale p-3">
      <input className={input} value={name} onChange={(event) => setName(event.target.value)} placeholder="Nome do bairro" maxLength={60} aria-label="Nome do bairro" />
      <input className={input} value={region} onChange={(event) => setRegion(event.target.value)} placeholder="Região (ex.: Zona Sul)" list="adm-regioes" aria-label="Região" />
      <datalist id="adm-regioes">
        {regions.map((item) => (
          <option key={item} value={item} />
        ))}
      </datalist>
      <input className={input} value={aliases} onChange={(event) => setAliases(event.target.value)} placeholder="Outros nomes, separados por vírgula" aria-label="Outros nomes" />
      <p className="text-[13px] text-stone">Outros nomes: como as pessoas ou os Correios escrevem (ex.: Jardins, Brooklin Paulista). Viram este bairro na hora.</p>
      <div className="flex gap-2">
        <button type="button" disabled={saving} onClick={() => void save()} className={`${smallButton} border-primary bg-primary text-primary-foreground`}>
          <Check className="size-4" aria-hidden="true" /> Salvar
        </button>
        <button type="button" onClick={() => onDone(false)} className={`${smallButton} border-mist`}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

function SuggestionRow({ city, row, ok, regions, reload }: { city: string; row: HoodRow; ok: HoodRow[]; regions: string[]; reload: () => void }) {
  const [mode, setMode] = useState<"idle" | "aprovar" | "trocar">("idle");
  const [into, setInto] = useState("");
  const remove = async (target: string | null) => {
    const result = await adminCall("admin_remove_neighborhood", { p_id: row.id, p_into: target });
    if (result.error) return toast.error(result.error);
    toast.success(target ? `Trocado por ${target}.` : "Apagado.");
    reload();
  };
  return (
    <li className="flex flex-col gap-2 border-t-2 border-mist px-2 py-3 first:border-0">
      <p className="text-[17px] font-extrabold">“{row.name}”</p>
      <p className="text-[14px] text-stone">
        {row.suggested_by ? `Escrito por ${row.suggested_by}` : "Escrito por uma diarista"} · {row.used === 1 ? "1 diarista usa" : `${row.used} diaristas usam`}
      </p>
      {mode === "aprovar" ? (
        <HoodEditor city={city} row={row} regions={regions} onDone={(changed) => (changed ? reload() : setMode("idle"))} />
      ) : mode === "trocar" ? (
        <div className="flex flex-col gap-2">
          <select className={input} value={into} onChange={(event) => setInto(event.target.value)} aria-label="Bairro certo">
            <option value="">Escolha o bairro certo…</option>
            {ok.map((item) => (
              <option key={item.id} value={item.name}>
                {item.name}
                {item.region ? ` (${item.region})` : ""}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <button type="button" disabled={!into} onClick={() => void remove(into)} className={`${smallButton} border-primary bg-primary text-primary-foreground disabled:opacity-50`}>
              Trocar
            </button>
            <button type="button" onClick={() => setMode("idle")} className={`${smallButton} border-mist`}>
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setMode("aprovar")} className={`${smallButton} border-primary text-primary`}>
            <Check className="size-4" aria-hidden="true" /> Aprovar
          </button>
          <button type="button" onClick={() => setMode("trocar")} className={`${smallButton} border-mist`}>
            Trocar por um da lista
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm(`Apagar “${row.name}”? Sai também do cadastro das diaristas que usam.`)) void remove(null);
            }}
            className={`${smallButton} border-mist text-error`}
          >
            <Trash2 className="size-4" aria-hidden="true" /> Apagar
          </button>
        </div>
      )}
    </li>
  );
}

export function NeighborhoodsAdmin() {
  const [city, setCity] = useState("São Paulo");
  const [rows, setRows] = useState<HoodRow[] | null>(null);
  const [editing, setEditing] = useState<string | "novo" | null>(null);

  const reload = useCallback(() => {
    if (!city) return;
    setEditing(null);
    void adminCall<{ items: HoodRow[] }>("admin_neighborhoods", { p_city: city }).then((result) => {
      if (result.error) toast.error(result.error);
      else setRows(result.data?.items ?? []);
    });
  }, [city]);

  useEffect(() => {
    setRows(null);
    reload();
  }, [reload]);

  const ok = (rows ?? []).filter((row) => row.status === "ok");
  const suggested = (rows ?? []).filter((row) => row.status === "sugerido");
  const regions = [...new Set(ok.map((row) => row.region).filter(Boolean))];
  const byRegion = [...regions, ""].map((region) => ({ region, items: ok.filter((row) => row.region === region) })).filter((group) => group.items.length > 0);

  const remove = async (row: HoodRow) => {
    if (!window.confirm(`Apagar “${row.name}” da lista? Sai também do cadastro das diaristas que usam.`)) return;
    const result = await adminCall("admin_remove_neighborhood", { p_id: row.id, p_into: null });
    if (result.error) return toast.error(result.error);
    reload();
  };

  return (
    <section className="flex flex-col gap-3" aria-labelledby="adm-bairros">
      <h2 id="adm-bairros" className="font-display text-[24px] font-extrabold">
        Bairros
      </h2>
      <p className="text-[16px] text-stone">
        A lista que aparece para a diarista escolher onde atende e para a cliente no pedido. Bairro que uma diarista escreve e não está aqui chega como sugestão.
      </p>
      <AnyCityPicker value={city} onChange={(next) => next && setCity(next)} label="Cidade" />

      {rows === null ? (
        <p className="text-[15px] text-stone">Carregando…</p>
      ) : (
        <>
          {suggested.length > 0 ? (
            <div className="flex flex-col gap-2">
              <p className="text-[17px] font-extrabold text-warning">
                {suggested.length === 1 ? "1 bairro para conferir" : `${suggested.length} bairros para conferir`}
              </p>
              <ul className="card-lar flex flex-col p-2">
                {suggested.map((row) => (
                  <SuggestionRow key={row.id} city={city} row={row} ok={ok} regions={regions} reload={reload} />
                ))}
              </ul>
            </div>
          ) : null}

          {editing === "novo" ? (
            <HoodEditor city={city} row={null} regions={regions} onDone={(changed) => (changed ? reload() : setEditing(null))} />
          ) : (
            <button type="button" onClick={() => setEditing("novo")} className={`${smallButton} self-start border-primary text-primary`}>
              <Plus className="size-4" aria-hidden="true" /> Incluir bairro
            </button>
          )}

          {ok.length === 0 ? (
            <p className="text-[15px] text-stone">Ainda não há lista de bairros para {city}. As diaristas escrevem o bairro e ele chega aqui para você conferir.</p>
          ) : (
            byRegion.map((group) => (
              <details key={group.region || "sem"} className="card-lar p-3">
                <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-[17px] font-extrabold">
                  <MapPin className="size-5 text-primary" aria-hidden="true" />
                  {group.region || "Sem região"} <span className="text-[15px] font-bold text-stone">({group.items.length})</span>
                </summary>
                <ul className="mt-2 flex flex-col">
                  {group.items.map((row) =>
                    editing === row.id ? (
                      <li key={row.id} className="py-2">
                        <HoodEditor city={city} row={row} regions={regions} onDone={(changed) => (changed ? reload() : setEditing(null))} />
                      </li>
                    ) : (
                      <li key={row.id} className="flex items-center gap-2 border-t-2 border-mist py-2 first:border-0">
                        <div className="flex-1">
                          <p className="text-[16px] font-extrabold">{row.name}</p>
                          <p className="text-[13px] text-stone">
                            {row.used > 0 ? `${row.used} diarista${row.used > 1 ? "s" : ""}` : "nenhuma diarista ainda"}
                            {row.aliases.length > 0 ? ` · também: ${row.aliases.join(", ")}` : ""}
                          </p>
                        </div>
                        <button type="button" onClick={() => setEditing(row.id)} className="flex size-11 items-center justify-center rounded-full border-2 border-mist" aria-label={`Editar ${row.name}`}>
                          <Pencil className="size-4" aria-hidden="true" />
                        </button>
                        <button type="button" onClick={() => void remove(row)} className="flex size-11 items-center justify-center rounded-full border-2 border-mist text-error" aria-label={`Apagar ${row.name}`}>
                          <Trash2 className="size-4" aria-hidden="true" />
                        </button>
                      </li>
                    ),
                  )}
                </ul>
              </details>
            ))
          )}
        </>
      )}
    </section>
  );
}
