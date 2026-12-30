// Painel: confirmar o celular novo de quem pediu a troca e trocar o login de quem não consegue mais entrar.
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { callLogin } from "@/components/lar/LoginChange";
import { adminCall, dateTimeBR } from "@/lib/admin";
import { loginLabel, loginToEmail } from "@/lib/loginId";
import { useAdminLive } from "@/lib/adminLive";

interface Row {
  id: string;
  old_login: string;
  new_login: string;
  code: string;
  created_at: string;
  name: string;
  phone: string;
}

export function LoginChangesAdmin() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    const result = await adminCall<Row[]>("admin_login_changes");
    setError(result.error);
    if (result.data) setRows(result.data);
  }, []);
  useEffect(() => void load(), [load]);
  useAdminLive(load);

  const act = async (row: Row, acao: "confirmar" | "desistir") => {
    const phone = loginLabel(row.new_login);
    if (!window.confirm(acao === "confirmar" ? `A mensagem com o código ${row.code} chegou do WhatsApp ${phone}? ${row.name || "A pessoa"} passa a entrar com esse celular.` : `Recusar a troca de ${row.name || "login"}?`)) return;
    setBusy(row.id);
    const result = await callLogin({ acao, id: row.id });
    setBusy(null);
    if (!result.ok) toast.error(result.error);
    else toast.success(acao === "confirmar" ? `Pronto. Agora entra com ${phone} e o mesmo PIN.` : "Troca recusada.");
    void load();
  };

  return (
    <section className="flex flex-col gap-3" aria-labelledby="troca-login">
      <h2 id="troca-login" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">Trocas de celular para confirmar</h2>
      <p className="text-[17px] text-stone">Só confirme se a mensagem chegou do WhatsApp novo, com o mesmo código. Mensagem de outro número não vale. Troca por e-mail não passa por aqui: o app confere sozinho.</p>
      {error ? <p className="rounded-2xl bg-error-bg p-4 font-bold text-error-deep">{error}</p> : null}
      {rows?.length === 0 ? <p className="card-lar p-5 text-[17px] font-bold text-stone">Nenhuma troca esperando.</p> : null}
      <ul className="flex flex-col gap-3">
        {(rows ?? []).map((row) => (
          <li key={row.id} className="card-lar flex flex-col gap-3 p-4">
            <div>
              <p className="text-[18px] font-extrabold">{row.name || "Sem nome"}</p>
              <p className="break-words text-[15px] text-stone">
                Hoje entra com {loginLabel(row.old_login)} · pediu {dateTimeBR(row.created_at)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl bg-foam p-4">
              <p>
                <span className="block text-[14px] font-bold text-stone">WhatsApp novo</span>
                <span className="text-[20px] font-extrabold">{loginLabel(row.new_login)}</span>
              </p>
              <p>
                <span className="block text-[14px] font-bold text-stone">Código</span>
                <span className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em] tracking-[0.15em] text-brand-deep">{row.code}</span>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy === row.id} onClick={() => void act(row, "confirmar")} className="min-h-12 flex-1 rounded-[16px] bg-primary px-4 text-[16px] font-extrabold text-primary-foreground disabled:opacity-60">
                Confirmar
              </button>
              <button type="button" disabled={busy === row.id} onClick={() => void act(row, "desistir")} className="min-h-12 rounded-[16px] border-2 border-mist bg-card px-4 text-[16px] font-extrabold text-error disabled:opacity-60">
                Recusar
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Na ficha da pessoa: para quem perdeu o e-mail ou o celular antigo e o PIN. */
export function LoginForce({ user, name, onDone }: { user: string; name: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [wanted, setWanted] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const login = loginToEmail(wanted);
    if (!login) return void toast.error("Confira o e-mail ou o celular com DDD.");
    if (!window.confirm(`${name} passa a entrar com ${loginLabel(login)}. Você conferiu que é ela mesma, por chamada de vídeo ou pessoalmente?`)) return;
    setBusy(true);
    const result = await callLogin({ acao: "trocar", user, novo: wanted });
    setBusy(false);
    if (!result.ok) return void toast.error(result.error);
    toast.success(`Pronto. Agora entra com ${loginLabel(login)}. Se ela esqueceu o PIN, crie um provisório em “Esqueceu o PIN”.`);
    setOpen(false);
    setWanted("");
    onDone();
  };
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="col-span-full min-h-12 rounded-2xl border-2 border-mist bg-card text-[16px] font-extrabold text-primary">
        Trocar o login dela
      </button>
    );
  }
  return (
    <div className="col-span-full flex flex-col gap-3 rounded-2xl bg-foam p-4">
      <p className="text-[15px] font-bold">Use só se ela não consegue entrar para trocar sozinha. Antes, confira quem é: quem tem o login tem a conta.</p>
      <input
        className="min-h-12 rounded-2xl border-2 border-mist bg-card px-3 text-[17px] focus:border-primary focus:outline-none"
        value={wanted}
        onChange={(event) => setWanted(event.target.value)}
        inputMode="email"
        autoCapitalize="none"
        autoComplete="off"
        placeholder="novo e-mail ou celular"
        aria-label={`Novo e-mail ou celular de ${name}`}
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => void save()} className="min-h-12 flex-1 rounded-[16px] bg-primary px-4 text-[16px] font-extrabold text-primary-foreground disabled:opacity-60">
          {busy ? "Trocando…" : "Trocar"}
        </button>
        <button type="button" disabled={busy} onClick={() => setOpen(false)} className="min-h-12 rounded-[16px] border-2 border-mist bg-card px-4 text-[16px] font-extrabold text-stone">
          Voltar
        </button>
      </div>
    </div>
  );
}
