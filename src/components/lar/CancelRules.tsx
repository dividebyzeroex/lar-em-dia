// "Se precisar desistir": as regras aparecem antes de a cliente confirmar, como pede o CDC.
import { cancelRules } from "@/lib/rules";

export function CancelRulesBox() {
  return (
    <section className="rounded-2xl bg-sol-tint p-4" aria-labelledby="desistir-titulo">
      <h3 id="desistir-titulo" className="text-[17px] font-extrabold">Se precisar desistir</h3>
      <dl className="mt-2 flex flex-col gap-1.5 text-[15px]">
        {cancelRules().map((rule) => (
          <div key={rule.when} className="flex justify-between gap-3">
            <dt className="flex-1 font-bold">{rule.when}</dt>
            <dd className="flex-1 text-right">{rule.pays}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[14px] text-stone">O valor que fica é da diarista, que reservou o dia, menos a taxa do Lustrei. Se a diarista faltar, devolvemos tudo.</p>
    </section>
  );
}
