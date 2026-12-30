import { IdentitySeal } from "@/components/lar/Identity";
import { useTopColor } from "@/lib/useTopColor";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Award,
  BadgeCheck,
  BellRing,
  Building2,
  ChevronRight,
  Loader2,
  MapPin,
  ShieldCheck,
  Sparkles,
  Star,
} from "lucide-react";
import { useEffect, useState } from "react";
import { SiteFooter } from "@/components/lar/SiteFooter";
import { BrandMark } from "@/components/lar/illustrations";
import { notOpenYet, prelaunchCities } from "@/lib/launch";
import {
  kindLabel,
  rememberResident,
  residentsPage,
  type ResidentsPage,
} from "@/lib/partners";
import { referencesText } from "@/lib/model";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/c/$code")({ component: Moradores });

const PLACE: Record<string, string> = {
  condominio: "do condomínio",
  administradora: "dos condomínios atendidos por",
  imobiliaria: "dos clientes de",
  construtora: "dos moradores de",
};

const WEEK = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const freeDay = (day: string) => {
  const date = new Date(`${day}T12:00:00`);
  return `${WEEK[date.getDay()]} ${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}`;
};

// Página que o condomínio (ou a imobiliária) divulga para os moradores.
function Moradores() {
  const { code } = Route.useParams();
  const [page, setPage] = useState<ResidentsPage | null | undefined>(undefined);
  // Cidade em pré-lançamento: o morador entra na lista de espera (o pedido ainda não abre).
  const [soon, setSoon] = useState(false);
  useTopColor("night");
  useTitle(
    page
      ? `Faxina para os moradores · ${page.name}`
      : "Faxina para moradores · Lustrei",
  );

  useEffect(() => {
    let alive = true;
    void residentsPage(code).then((found) => {
      if (!alive) return;
      setPage(found);
      if (!found) return;
      rememberResident(found);
      void prelaunchCities().then(
        (cities) =>
          alive && setSoon(notOpenYet(cities, found.city, found.neighborhood)),
      );
    });
    return () => {
      alive = false;
    };
  }, [code]);

  if (page === undefined) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background text-primary">
        <Loader2 className="size-10 animate-spin" aria-hidden="true" />
        <span className="sr-only">Carregando</span>
      </main>
    );
  }
  if (page === null) {
    return (
      <main className="mx-auto flex min-h-screen max-w-[480px] flex-col justify-center gap-4 px-5 text-center">
        <BrandMark className="mx-auto size-14" />
        <h1 className="font-display text-[28px] font-extrabold">
          Esta página não está disponível
        </h1>
        <p className="text-[18px] font-semibold text-stone">
          Você ainda pode pedir faxina para as diaristas da sua região.
        </p>
        <Link
          to="/pedir"
          className="flex min-h-16 items-center justify-center rounded-[20px] bg-primary text-[20px] font-extrabold text-primary-foreground"
        >
          Solicitar faxina
        </Link>
      </main>
    );
  }

  const where =
    page.kind === "condominio"
      ? `Moradores ${PLACE.condominio} ${page.name}`
      : `${kindLabel(page.kind)} ${page.name}`;
  return (
    <div className="min-h-screen bg-background">
      <header className="bg-linear-to-br from-night via-brand-deep to-primary px-5 pb-10 pt-6 text-primary-foreground">
        <div className="mx-auto flex max-w-3xl flex-col gap-5">
          <Link
            to="/"
            className="flex items-center gap-2"
            aria-label="Lustrei, página inicial"
          >
            <BrandMark className="size-10" />
            <span className="font-display text-[24px] font-extrabold">
              Lustrei
            </span>
          </Link>
          <span className="inline-flex w-fit items-center gap-2 rounded-full bg-sol px-4 py-2 text-[15px] font-extrabold text-night">
            <ShieldCheck className="size-5" aria-hidden="true" />{" "}
            {page.kind === "condominio" ? "Condomínio parceiro" : "Parceiro"}{" "}
            Lustrei
          </span>
          <div>
            <p className="text-[18px] font-extrabold text-sol">{where}</p>
            <h1 className="mt-1 font-display text-[36px] font-extrabold leading-[1.05] sm:text-[48px]">
              Faxina com diarista perto de você.
            </h1>
            <p className="mt-3 flex items-center gap-2 text-[19px] font-bold text-white">
              <MapPin className="size-5 shrink-0" aria-hidden="true" />{" "}
              {page.neighborhood}, {page.city}
            </p>
          </div>
          <Link
            to="/pedir"
            className="flex min-h-[72px] items-center justify-center gap-2 rounded-[22px] bg-manga px-6 text-[22px] font-extrabold text-night shadow-[0_4px_0_var(--manga-escura)] transition active:translate-y-[2px]"
          >
            {soon ? (
              <BellRing className="size-6" aria-hidden="true" />
            ) : (
              <Sparkles className="size-6" aria-hidden="true" />
            )}{" "}
            {soon ? "Me avise quando abrir" : "Solicitar faxina"}
          </Link>
          <p className="text-center text-[16px] font-semibold text-brand-soft">
            {soon
              ? `O Lustrei está reunindo diaristas em ${page.city}. Deixe seu WhatsApp e seja das primeiras pessoas a pedir.`
              : "Você escolhe o dia e a diarista. O pagamento é direto para ela, no Pix."}
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 pb-12 pt-8 sm:px-8">
        {page.slots > 0 || page.group.length > 0 ? (
          <section className="mb-10" aria-labelledby="grupo-title">
            <h2
              id="grupo-title"
              className="font-display text-[28px] font-extrabold leading-tight"
            >
              Diaristas do prédio
            </h2>
            {page.group.length === 0 ? (
              <p className="mt-3 rounded-2xl bg-card p-4 text-[18px] font-semibold">
                Ainda não há diaristas no grupo do prédio. Veja abaixo as
                diaristas do bairro.
              </p>
            ) : (
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {page.group.map((pro) => (
                  <li
                    key={pro.slug}
                    className="card-lar flex flex-col gap-3 border-2 border-primary p-4"
                  >
                    <div>
                      <p className="text-[21px] font-extrabold">{pro.name}</p>
                      <p className="flex flex-wrap items-center gap-x-3 text-[16px] font-bold text-stone">
                        {pro.rating ? (
                          <span className="flex items-center gap-1 text-foreground">
                            <Star
                              className="size-4 fill-sol text-gold"
                              aria-hidden="true"
                            />{" "}
                            {pro.rating.toFixed(1)} ({pro.reviewCount})
                          </span>
                        ) : (
                          <span>Nova no Lustrei</span>
                        )}
{pro.references ? <span>{referencesText(pro.references)}</span> : null}
{pro.identityAt ? <IdentitySeal /> : null}
                        {pro.jobsDone > 0 ? (
                          <span>
                            {pro.jobsDone} faxina{pro.jobsDone > 1 ? "s" : ""}
                          </span>
                        ) : null}
                      </p>
                    </div>
                    {pro.freeDays.length > 0 ? (
                      <div>
                        <p className="text-[15px] font-extrabold text-success">
                          Dias livres
                        </p>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {pro.freeDays.map((day) => (
                            <span
                              key={day}
                              className="rounded-full bg-brand-pale px-3 py-1 text-[14px] font-bold text-primary"
                            >
                              {freeDay(day)}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="text-[15px] font-extrabold text-warning">
                        Agenda cheia nos próximos dias
                      </p>
                    )}
                    <div
                      className={
                        soon
                          ? "mt-auto grid gap-2"
                          : "mt-auto grid grid-cols-2 gap-2"
                      }
                    >
                      <Link
                        to="/$slug"
                        params={{ slug: pro.slug }}
                        className="flex min-h-12 items-center justify-center rounded-[16px] border-2 border-mist bg-card text-[16px] font-extrabold"
                      >
                        Ver perfil
                      </Link>
                      {soon ? null : (
                        <Link
                          to="/pedir"
                          search={{ diarista: pro.slug }}
                          className="flex min-h-12 items-center justify-center gap-1 rounded-[16px] bg-primary text-[16px] font-extrabold text-primary-foreground"
                        >
                          Pedir{" "}
                          <ChevronRight className="size-4" aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {page.group.length > 0 &&
            page.group.every((pro) => pro.freeDays.length === 0) ? (
              <p className="mt-3 text-[17px] font-semibold">
                As diaristas do prédio estão com a agenda cheia. Veja as outras
                diaristas do bairro abaixo ou faça um pedido geral.
              </p>
            ) : null}
            {page.slots > page.group.length ? (
              <Link
                to="/sou-diarista"
                hash="predios"
                className="mt-3 block text-[16px] font-extrabold text-primary underline underline-offset-4"
              >
                É diarista? Este prédio tem {page.slots - page.group.length}{" "}
                vaga{page.slots - page.group.length > 1 ? "s" : ""}. Quero
                entrar
              </Link>
            ) : null}
          </section>
        ) : null}

        <h2 className="font-display text-[28px] font-extrabold leading-tight">
          {soon
            ? `Diaristas já cadastradas para ${page.neighborhood}`
            : `Diaristas que atendem ${page.neighborhood}`}
        </h2>
        {page.pros.length === 0 ? (
          <p className="mt-4 rounded-2xl bg-card p-4 text-[18px] font-semibold">
            {soon
              ? "Estamos trazendo diaristas para este bairro. Deixe seu WhatsApp e avisamos quando abrir."
              : "Ainda estamos trazendo diaristas para este bairro. Faça o seu pedido: ele vai para as diaristas que atendem a região."}
          </p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {page.pros.map((pro) => (
              <li key={pro.slug} className="card-lar flex flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[21px] font-extrabold">{pro.name}</p>
                    <p className="flex flex-wrap items-center gap-x-3 text-[16px] font-bold text-stone">
                      {pro.rating ? (
                        <span className="flex items-center gap-1 text-foreground">
                          <Star
                            className="size-4 fill-sol text-gold"
                            aria-hidden="true"
                          />{" "}
                          {pro.rating.toFixed(1)} ({pro.reviewCount})
                        </span>
                      ) : (
                        <span>Nova no Lustrei</span>
                      )}
{pro.references ? <span>{referencesText(pro.references)}</span> : null}
{pro.identityAt ? <IdentitySeal /> : null}
                      {pro.jobsDone > 0 ? (
                        <span>
                          {pro.jobsDone} faxina{pro.jobsDone > 1 ? "s" : ""}
                        </span>
                      ) : null}
                    </p>
                  </div>
                  {pro.founder ? (
                    <Award
                      className="size-6 shrink-0 text-gold"
                      aria-label="Diarista Fundadora"
                    />
                  ) : null}
                </div>
                {pro.fromPartner ? (
                  <p className="flex items-center gap-2 text-[15px] font-extrabold text-success">
                    <BadgeCheck className="size-5" aria-hidden="true" />{" "}
                    Indicada por {page.name}
                  </p>
                ) : null}
                {pro.lastReview ? (
                  <p className="text-[16px] italic text-foreground/80">
                    “{pro.lastReview}”
                  </p>
                ) : null}
                <div
                  className={
                    soon
                      ? "mt-auto grid gap-2"
                      : "mt-auto grid grid-cols-2 gap-2"
                  }
                >
                  <Link
                    to="/$slug"
                    params={{ slug: pro.slug }}
                    className="flex min-h-12 items-center justify-center rounded-[16px] border-2 border-mist bg-card text-[16px] font-extrabold"
                  >
                    Ver perfil
                  </Link>
                  {soon ? null : (
                    <Link
                      to="/pedir"
                      search={{ diarista: pro.slug }}
                      className="flex min-h-12 items-center justify-center gap-1 rounded-[16px] bg-primary text-[16px] font-extrabold text-primary-foreground"
                    >
                      Pedir{" "}
                      <ChevronRight className="size-4" aria-hidden="true" />
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        <section
          className="mt-10 flex flex-col gap-3"
          aria-labelledby="como-moradores"
        >
          <h2
            id="como-moradores"
            className="font-display text-[28px] font-extrabold"
          >
            Como funciona
          </h2>
          {[
            "Você diz o dia, o horário e o tamanho da casa.",
            "As diaristas da região respondem com o preço delas.",
            "Você compara o preço e o perfil de cada uma e escolhe.",
            "Depois da faxina, você paga direto para a diarista e avalia.",
          ].map((text, index) => (
            <p
              key={text}
              className="flex items-start gap-3 text-[18px] font-semibold"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-pale font-extrabold text-primary">
                {index + 1}
              </span>
              {text}
            </p>
          ))}
          <p className="mt-2 flex items-center gap-2 text-[15px] font-semibold text-stone">
            <Building2 className="size-5" aria-hidden="true" /> {page.name}{" "}
            divulga o Lustrei, mas não faz nem cobra as faxinas.
          </p>
          <p className="text-[15px] font-semibold text-stone">
            As diaristas são profissionais autônomas e cada faxina é combinada entre você e a diarista. O condomínio e o Lustrei não respondem pela faxina, pelo pagamento nem por furto ou dano. Guarde objetos de valor e acompanhe a primeira faxina.{" "}
            <Link to="/termos" hash="seguranca" className="font-extrabold text-primary underline">
              Regras
            </Link>
          </p>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
