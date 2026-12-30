import { Gift, MessageCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { adminCall, dateBR } from "@/lib/admin";
import { formatBRL, whatsappLink } from "@/lib/model";
import { loadAppSettings, type AppSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";

interface PromoData {
  used: number;
  friends: number;
  friends_done: number;
  credits_open: number;
  handed: number;
  to_pay: { id: string; name: string; phone: string; pix_key: string | null; total: number; items: { client: string | null; date: string | null; amount: number }[] }[];
  prizes: { id: string; name: string; phone: string; status: "fila" | "conferir" | "credito" | "enviando"; created_at: string; clients: { client: string; to: string; at: string }[] | null }[];
}

const PROMOS = [
  {
    key: "promo_repasse",
    field: "promoRepasse",
    title: "Repasse entre diaristas",
    text: "A cada 3 clientes próprias que a diarista passa para uma amiga, novas no Lustrei e com faxina feita, ela ganha 1 mês grátis. Você confere antes de dar.",
  },
  {
    key: "promo_clientes",
    field: "promoClients",
    title: "Cliente indica cliente",
    text: "R$ 20 para a amiga na primeira faxina e R$ 20 para quem indicou, na próxima. A cliente paga menos e você completa no Pix da diarista.",
  },
  {
    key: "promo_diaristas",
    field: "promoPros",
    title: "Diarista indica diarista (Indique 5)",
    text: "R$ 30 por colega, contados na 2ª mensalidade, e bônus de R$ 30 na 3ª e na 5ª. Ao ligar, o teste de quem chega por convite passa a 14 dias; ao desligar, volta a 30.",
  },
] as const;

const PRIZE: Record<PromoData["prizes"][number]["status"], string> = {
  fila: "Na fila: não coube no teto do mês. Entra sozinho quando couber.",
  conferir: "Confira se são clientes de verdade antes de dar.",
  credito: "O desconto no cartão sai na próxima rodada diária.",
  enviando: "Enviando o desconto. Se ficar assim até amanhã, confira no Stripe.",
};

export function PromosAdmin() {
  const [data, setData] = useState<PromoData | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [cap, setCap] = useState("");

  const reload = useCallback(() => {
    void adminCall<PromoData>("admin_promos").then((result) => (result.error ? toast.error(result.error) : setData(result.data)));
    void loadAppSettings(true).then((value) => {
      setSettings(value);
      setCap(String(value.promoCap));
    });
  }, []);
  useEffect(reload, [reload]);

  const set = async (key: string, value: number, message: string) => {
    const result = await adminCall<boolean>("admin_set_setting", { p_key: key, p_value: value });
    if (result.error) return void toast.error(result.error);
    toast.success(message);
    reload();
  };

  const pay = async (row: PromoData["to_pay"][number]) => {
    if (!window.confirm(`Confirma que fez o Pix de ${formatBRL(Number(row.total))} para ${row.name}?`)) return;
    const result = await adminCall<number>("admin_promo_pay", { p_pro: row.id });
    if (result.error) return void toast.error(result.error);
    toast.success(`${formatBRL(Number(result.data))} marcado como pago`);
    reload();
  };

  const decide = async (id: string, ok: boolean, name: string) => {
    if (!window.confirm(ok ? `Dar 1 mês grátis para ${name}?` : `Recusar o prêmio de ${name}? Estas clientes não contam de novo.`)) return;
    const result = await adminCall<string>("admin_repasse_set", { p_id: id, p_ok: ok });
    if (result.error) return void toast.error(result.error);
    toast.success(ok ? "Mês grátis dado" : "Prêmio recusado");
    reload();
  };

  if (!data || !settings) return <p className="text-stone">Carregando…</p>;
  const total = data.to_pay.reduce((sum, row) => sum + Number(row.total), 0);

  return (
    <section className="flex flex-col gap-4" aria-labelledby="adm-promos">
      <h2 id="adm-promos" className="flex items-center gap-2 font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">
        <Gift className="size-6 text-primary" aria-hidden="true" /> Promoções
      </h2>
      {PROMOS.map((promo) => {
        const on = settings[promo.field];
        return (
          <div key={promo.key} className="card-lar flex items-start gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="text-[18px] font-extrabold">{promo.title}</p>
              <p className="mt-1 text-[15px] font-semibold text-stone">{promo.text}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={on}
              aria-label={promo.title}
              onClick={() => {
                if (!window.confirm(on ? `Desligar "${promo.title}"? O que já foi prometido continua valendo.` : `Ligar "${promo.title}"? Começa a aparecer no app agora.`)) return;
                void set(promo.key, on ? 0 : 1, on ? "Promoção desligada" : "Promoção ligada");
              }}
              className={cn("min-h-12 shrink-0 rounded-full px-5 text-[15px] font-extrabold", on ? "bg-brand text-white" : "border-2 border-mist bg-card text-stone")}
            >
              {on ? "Ligada" : "Desligada"}
            </button>
          </div>
        );
      })}

      <div className="card-lar flex flex-col gap-2 p-4">
        <p className="text-[18px] font-extrabold">
          {formatBRL(Number(data.used))} de {formatBRL(settings.promoCap)} neste mês
        </p>
        <p className="text-[15px] font-semibold text-stone">Teto do repasse e da indicação entre clientes juntos. Quando acaba, o app para de dar desconto novo e os meses grátis esperam na fila.</p>
        <label className="flex flex-wrap items-center gap-2 text-[15px] font-bold">
          Teto do mês: R$
          <input
            className="min-h-12 w-28 rounded-2xl border-2 border-mist bg-card px-3 text-center text-[17px] font-extrabold focus:border-primary focus:outline-none"
            inputMode="numeric"
            value={cap}
            onChange={(event) => setCap(event.target.value.replace(/\D/g, "").slice(0, 5))}
          />
          {cap !== "" && Number(cap) !== settings.promoCap ? (
            <button type="button" onClick={() => void set("promo_teto", Number(cap), "Teto salvo")} className="min-h-12 rounded-[16px] bg-primary px-5 text-[15px] font-extrabold text-primary-foreground">
              Salvar
            </button>
          ) : null}
        </label>
        <p className="text-[15px] font-semibold">
          {data.friends} {data.friends === 1 ? "amiga indicada" : "amigas indicadas"}, {data.friends_done} com faxina feita · {data.handed} {data.handed === 1 ? "cliente repassada" : "clientes repassadas"} · {formatBRL(Number(data.credits_open))} em descontos ainda não usados
        </p>
      </div>

      <h3 className="font-display text-[20px] font-extrabold">Completar no Pix das diaristas{total > 0 ? `: ${formatBRL(total)}` : ""}</h3>
      {data.to_pay.length === 0 ? <p className="rounded-2xl bg-card p-4 font-semibold text-stone">Nada para pagar agora.</p> : null}
      {data.to_pay.map((row) => (
        <div key={row.id} className="card-lar flex flex-col gap-2 p-4">
          <p className="text-[18px] font-extrabold">{row.name}</p>
          <p className="text-[15px] font-semibold">Chave Pix: {row.pix_key ? <strong>{row.pix_key}</strong> : <span className="text-goiaba">não cadastrada</span>}</p>
          <ul className="text-[15px]">
            {row.items.map((item, index) => (
              <li key={index}>
                {item.date ? dateBR(item.date) : "–"} · {item.client ?? "Cliente"} · {formatBRL(Number(item.amount))}
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => void pay(row)} className="min-h-12 rounded-[16px] bg-primary px-5 text-[16px] font-extrabold text-primary-foreground">
            Fiz o Pix de {formatBRL(Number(row.total))}
          </button>
        </div>
      ))}

      <h3 className="font-display text-[20px] font-extrabold">Meses grátis do repasse</h3>
      {data.prizes.length === 0 ? <p className="rounded-2xl bg-card p-4 font-semibold text-stone">Nenhum para conferir.</p> : null}
      {data.prizes.map((prize) => (
        <div key={prize.id} className="card-lar flex flex-col gap-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[18px] font-extrabold">{prize.name}</p>
            <a href={whatsappLink(prize.phone, `Oi, ${prize.name.split(" ")[0]}! Aqui é do Lustrei.`)} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-[15px] font-extrabold text-primary">
              <MessageCircle className="size-4" aria-hidden="true" /> WhatsApp
            </a>
          </div>
          <p className="text-[15px] font-semibold text-stone">{PRIZE[prize.status]}</p>
          <ul className="text-[15px]">
            {(prize.clients ?? []).map((item, index) => (
              <li key={index}>
                {dateBR(item.at)} · {item.client}, para {item.to}
              </li>
            ))}
          </ul>
          {prize.status === "conferir" ? (
            <div className="flex gap-2">
              <button type="button" onClick={() => void decide(prize.id, true, prize.name)} className="min-h-12 flex-1 rounded-[16px] bg-primary px-5 text-[16px] font-extrabold text-primary-foreground">
                Dar 1 mês grátis
              </button>
              <button type="button" onClick={() => void decide(prize.id, false, prize.name)} className="min-h-12 rounded-[16px] border-2 border-mist px-5 text-[16px] font-extrabold text-stone">
                Recusar
              </button>
            </div>
          ) : null}
        </div>
      ))}
    </section>
  );
}
