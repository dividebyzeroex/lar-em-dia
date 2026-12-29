import { createFileRoute, Link } from "@tanstack/react-router";
import { CalendarDays, Check, CircleSlash, Diamond, Home, MapPin, MessageSquare, ShieldCheck, Star, Users, UsersRound, Volume2 } from "lucide-react";
import { BrandMark, EmptyAgendaIllustration, JobDoneIllustration, WelcomeIllustration } from "@/components/lar/illustrations";
import { Avatar, Badge, BrandName, Button, IconChip, SampleBadge, WarningBox } from "@/components/lar/ui";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/guia")({ component: Guia });

const colorGroups = [
  {
    name: "Marca",
    colors: [
      { name: "Verde Lustrei", hex: "#1D9682", on: "#F3FFFC", contrast: "3,6:1 com branco", use: "Botão principal e links. Letra branca só grande e em negrito." },
      { name: "Menta", hex: "#5FF0D0", on: "#0B211E", contrast: "11,9:1 com Noite", use: "Destaque no fundo escuro, pedido expresso, ícones." },
      { name: "Fundo", hex: "#050D0D", on: "#F3FFFC", contrast: "19,2:1 com branco", use: "Fundo das telas. No alto das telas, verde #0F5A50 que some nos cantos." },
      { name: "Cartão", hex: "#0E2422", on: "#F3FFFC", contrast: "15,9:1 com branco", use: "Cartões, campos e listas sobre o fundo." },
    ],
  },
  {
    name: "Calor",
    colors: [
      { name: "Manga", hex: "#FF9446", on: "#0B211E", contrast: "7,7:1 com Noite", use: "Destaque: pedido novo, botão Pedir faxina, faxina pesada." },
      { name: "Sol", hex: "#FFCB45", on: "#0B211E", contrast: "11,1:1 com Noite", use: "Estrelas, botão Ouvir, foco do teclado." },
      { name: "Goiaba", hex: "#FF6F7D", on: "#0B211E", contrast: "fundo escuro", use: "Só ilustração e carinho. Nunca para erro." },
    ],
  },
  {
    name: "Estados e neutros",
    colors: [
      { name: "Confirmado", hex: "#24914F", on: "#F3FFFC", contrast: "3,9:1 com branco", use: "Confirmo, Aceitar, Recebi. Texto verde claro #9BE7BD." },
      { name: "Atenção", hex: "#E0A23A", on: "#050D0D", contrast: "8,8:1 no fundo", use: "Texto de aviso sobre fundo âmbar escuro." },
      { name: "Erro", hex: "#D9503F", on: "#F3FFFC", contrast: "4,0:1 com branco", use: "Falha de envio, Não vou conseguir. Texto de erro #FFB0A5." },
      { name: "Pedra", hex: "#A9C9C3", on: "#050D0D", contrast: "11,1:1 no fundo", use: "Texto secundário, legendas, ícone inativo." },
      { name: "Névoa", hex: "#1F3D39", on: "#F3FFFC", contrast: "borda", use: "Bordas, divisórias, botão desativado." },
    ],
  },
];

const icons = [
  { icon: Home, label: "Hoje", tone: "turquoise" as const },
  { icon: CalendarDays, label: "Agenda", tone: "turquoise" as const },
  { icon: Users, label: "Clientes", tone: "turquoise" as const },
  { icon: Diamond, label: "Pix", tone: "green" as const },
  { icon: Volume2, label: "Ouvir", tone: "sol" as const },
  { icon: MapPin, label: "Endereço", tone: "manga" as const },
  { icon: Check, label: "Confirmo", tone: "green" as const },
  { icon: CircleSlash, label: "Não vou", tone: "red" as const },
  { icon: Star, label: "Avaliação", tone: "sol" as const },
  { icon: UsersRound, label: "Colega", tone: "turquoise" as const },
  { icon: ShieldCheck, label: "Verificada", tone: "turquoise" as const },
  { icon: MessageSquare, label: "Mensagem", tone: "manga" as const },
];

function Guia() {
  useTitle("Guia da marca · Lustrei");
  return (
    <main className="min-h-screen bg-background">
      <header className="bg-hero px-5 py-10 text-primary-foreground">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-5">
          <Link to="/" className="flex items-center gap-3"><BrandMark /><BrandName /></Link>
          <SampleBadge dark />
        </div>
        <div className="mx-auto mt-8 max-w-6xl">
          <p className="text-[17px] font-extrabold text-sol">Versão 1 · dezembro de 2026</p>
          <h1 className="font-display text-[44px] font-extrabold">Guia da marca</h1>
          <p className="mt-3 max-w-2xl text-[20px] text-brand-soft">
            A ferramenta da diarista, com a cara de casa limpa: cores de água e sol, letras redondas, ícones grandes e frases de colega.
          </p>
        </div>
      </header>
      <div className="mx-auto flex max-w-6xl flex-col gap-12 px-5 py-10">
        <section>
          <h2 className="font-display text-3xl font-extrabold">Paleta: água, sol e manga</h2>
          <p className="mt-2 max-w-3xl text-[18px] text-stone">
            Turquesa é a marca e a ação principal. Manga e Sol dão calor e chamam atenção. Noite é o texto. Verde, âmbar e vermelho só aparecem para dizer se algo deu certo, precisa de cuidado ou falhou.
          </p>
          <div className="mt-4 flex h-6 overflow-hidden rounded-full" role="img" aria-label="Proporção na tela: 55% Espuma, 25% Turquesa, 10% Noite, 7% Manga, 3% Sol">
            <span className="h-full border border-mist bg-foam" style={{ width: "55%" }} />
            <span className="h-full bg-primary" style={{ width: "25%" }} />
            <span className="h-full bg-night" style={{ width: "10%" }} />
            <span className="h-full bg-manga" style={{ width: "7%" }} />
            <span className="h-full bg-sol" style={{ width: "3%" }} />
          </div>
          <p className="mt-2 text-[15px] font-bold text-stone">Proporção na tela: 55% Espuma · 25% Turquesa · 10% Noite · 7% Manga · 3% Sol</p>
          {colorGroups.map((group) => (
            <div key={group.name} className="mt-6">
              <h3 className="text-[19px] font-extrabold">{group.name}</h3>
              <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {group.colors.map((color) => (
                  <article key={color.name} className="card-lar overflow-hidden">
                    <div className="flex h-24 items-end justify-between p-4 font-display text-2xl font-extrabold" style={{ backgroundColor: color.hex, color: color.on }}>
                      <span>Aa</span>
                      <span className="text-[14px] font-body font-extrabold">{color.contrast}</span>
                    </div>
                    <div className="p-4">
                      <h4 className="text-[19px] font-extrabold">{color.name}</h4>
                      <p className="text-[15px] font-bold text-stone">{color.hex}</p>
                      <p className="mt-2 text-[16px]">{color.use}</p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          ))}
        </section>

        <section className="card-lar p-6">
          <h2 className="font-display text-3xl font-extrabold">Tipografia</h2>
          <p className="mt-2 text-[18px] text-stone">
            Outfit em tudo, títulos e texto: letra redonda, branca sobre o fundo escuro, séria sem ser fria. No app da diarista, nada abaixo de 17 px.
          </p>
          <div className="mt-5 divide-y-2 divide-mist border-t-2 border-mist">
            {[
              ["Número grande · Outfit 650 · 40/44", "font-display text-[40px] font-extrabold leading-[1.1]", "R$ 720 esta semana"],
              ["Título 1 · Outfit 650 · 32/36", "font-display text-[32px] font-extrabold leading-[1.12]", "Bom dia, Maria"],
              ["Título 2 · Outfit 600 · 24/28", "font-display text-[24px] font-bold", "Pedido novo"],
              ["Corpo · Outfit 400 · 18/27", "text-[18px]", "Sexta-feira, 9h, casa média no Jardim."],
              ["Botão · Outfit 650 · 18", "text-[18px] font-extrabold", "Aceitar"],
              ["Legenda · Outfit 600 · 15/20", "text-[15px] font-bold text-stone", "Vence dia 10 · Pix"],
            ].map(([label, cls, sample]) => (
              <div key={label} className="grid gap-2 py-4 sm:grid-cols-[260px_1fr] sm:items-baseline">
                <span className="text-[15px] font-bold text-stone">{label}</span>
                <span className={cls}>{sample}</span>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h2 className="font-display text-3xl font-extrabold">Ícones</h2>
          <p className="mt-2 max-w-3xl text-[18px] text-stone">
            Traço de 2 px com pontas redondas, sempre dentro de um círculo colorido e sempre com o nome escrito. Ícone sozinho, sem palavra, nunca.
          </p>
          <div className="card-lar mt-5 grid grid-cols-3 gap-6 p-6 sm:grid-cols-4 lg:grid-cols-6">
            {icons.map((item) => (
              <IconChip key={item.label} icon={item.icon} label={item.label} tone={item.tone} vertical />
            ))}
          </div>
        </section>

        <section className="rounded-3xl bg-night p-6 text-primary-foreground">
          <h2 className="font-display text-3xl font-extrabold">Ilustração e fotografia</h2>
          <p className="mt-2 max-w-3xl text-[18px] text-brand-soft">
            Ilustrações planas, luz do alto à direita, sombra num tom mais escuro da mesma cor e bolhas de sabão como marca registrada. Aparecem nos momentos de emoção.
          </p>
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            {[
              ["Boas-vindas", "Primeira tela do cadastro.", <WelcomeIllustration key="w" className="w-full rounded-3xl bg-primary p-3" />],
              ["Faxina feita", "Depois do Terminei e do Pix recebido.", <JobDoneIllustration key="j" className="w-full rounded-3xl bg-card p-3" />],
              ["Lista vazia", "Agenda sem faxinas: chama para mandar o link.", <EmptyAgendaIllustration key="e" className="w-full" />],
            ].map(([title, text, art]) => (
              <figure key={String(title)} className="flex flex-col gap-2">
                {art}
                <figcaption>
                  <strong className="block text-[18px]">{title}</strong>
                  <span className="text-[16px] text-brand-soft">{text}</span>
                </figcaption>
              </figure>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-6">
            <span className="flex items-center gap-3"><Avatar initial="M" name="Maria" verified tone="turquoise" /> Anel turquesa: verificada</span>
            <span className="flex items-center gap-3"><Avatar initial="J" name="Joana" recommended tone="goiaba" /> Anel sol: indicada por colega</span>
          </div>
        </section>

        <section>
          <h2 className="font-display text-3xl font-extrabold">Componentes e estados</h2>
          <p className="mt-2 text-[18px] text-stone">Toda área de toque tem pelo menos 56 px no app da diarista e 48 px no do cliente. Cada estado muda cor e texto, nunca só a cor.</p>
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <div className="card-lar flex flex-col gap-4 p-6">
              <Button>Ação principal</Button>
              <Button variant="success" icon={<Check className="size-5" aria-hidden="true" />}>Confirmo</Button>
              <Button variant="manga">Destaque</Button>
              <Button variant="secondary">Secundário</Button>
              <Button variant="danger">Não vou conseguir</Button>
              <Button sending>Enviar</Button>
              <Button disabled>Desativado</Button>
            </div>
            <div className="card-lar flex flex-col gap-4 p-6">
              <div className="flex flex-wrap gap-2">
                <Badge tone="confirmed">Confirmada</Badge>
                <Badge tone="waiting">Esperando resposta</Badge>
                <Badge tone="absence">Falta avisada</Badge>
                <Badge tone="new">Novo</Badge>
                <Badge tone="verified">Verificada</Badge>
              </div>
              <WarningBox>A casa da Ana já tem 2 dias por semana. Um terceiro dia pode virar vínculo de empregada doméstica.</WarningBox>
              <div className="rounded-2xl bg-success-bg p-4 font-bold text-success-deep">Deu certo · Pronto! A Carla vai receber a confirmação.</div>
              <div className="rounded-2xl bg-warning-bg p-4 font-bold text-warning">Esperando · Esperando a Maria confirmar.</div>
              <div className="rounded-2xl bg-error-bg p-4 font-bold text-error-text">Não deu · Não conseguimos enviar. Tente de novo.</div>
              <div className="rounded-2xl bg-brand-pale p-4 font-bold text-brand-deep">Vazio · Nenhum pedido novo agora.</div>
              <div className="rounded-2xl bg-disabled p-4 font-bold text-foreground">Sem internet agora. Guardamos e enviamos depois.</div>
            </div>
          </div>
        </section>

        <section aria-labelledby="movimento-title">
          <h2 id="movimento-title" className="font-display text-3xl font-extrabold">Movimento</h2>
          <p className="mt-2 max-w-2xl text-[18px] text-stone">
            Cada troca de tela mostra para onde a pessoa foi, e nenhuma passa de 300 ms. Se o celular pede para reduzir movimento, nada se mexe.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {[
              { title: "Avançar", rule: "A tela nova entra pela direita em 240 ms.", demo: "vt-in-right" },
              { title: "Voltar", rule: "A tela anterior volta pela esquerda em 240 ms.", demo: "vt-in-left" },
              { title: "Trocar de aba", rule: "Só esmaece em 160 ms. As abas e o topo ficam parados.", demo: "vt-fade-in" },
              { title: "Comemorar", rule: "Pedido feito e Pix recebido sobem de baixo em 300 ms.", demo: "vt-in-up" },
            ].map((item) => (
              <div key={item.title} className="card-lar flex items-center gap-4 p-5">
                <span className="relative flex h-16 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-mist bg-foam" aria-hidden="true">
                  <span
                    className="block h-10 w-8 rounded-md bg-primary"
                    style={{ animation: `${item.demo} 1.6s cubic-bezier(0.22, 1, 0.36, 1) infinite` }}
                  />
                </span>
                <span>
                  <span className="block font-display text-[22px] font-extrabold">{item.title}</span>
                  <span className="block text-[17px] text-stone">{item.rule}</span>
                </span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[17px] font-bold text-stone">Folhas de escolha sobem de baixo, mensagens novas aparecem como bolhas, e todo botão afunda um pouco ao toque.</p>
        </section>

        <section className="card-lar overflow-hidden">
          <div className="p-5">
            <h2 className="font-display text-3xl font-extrabold">Tom de voz</h2>
            <p className="mt-2 text-[18px] text-stone">Fala como uma colega que já trabalha há anos e quer ajudar: frases curtas, "você", verbo no começo. Nada de juridiquês, nada de bronca.</p>
          </div>
          <div className="grid grid-cols-2 bg-night p-4 font-extrabold text-primary-foreground"><span>Diga</span><span>Evite</span></div>
          {[
            ["Pedido novo: sexta, 9h, no Jardim.", "Você recebeu uma nova solicitação de serviço."],
            ["Não vai conseguir? Escolha quem vai no seu lugar.", "Cancelamentos geram penalidades conforme os termos."],
            ["Seu plano vence dia 10. Se atrasar, o link pausa.", "Regularize sua assinatura para evitar suspensão."],
            ["Recebeu? Toque em Recebi.", "Confirme o recebimento do pagamento via Pix."],
            ["Não conseguimos enviar. Tente de novo.", "Erro 500. Falha na requisição."],
          ].map(([say, avoid]) => (
            <div key={say} className="grid grid-cols-2 border-t-2 border-mist p-4 text-[16px]">
              <span className="pr-3 font-bold text-success">{say}</span>
              <span className="text-stone line-through decoration-error/50">{avoid}</span>
            </div>
          ))}
        </section>

        <section className="rounded-3xl bg-primary p-6 text-primary-foreground">
          <h2 className="font-display text-3xl font-extrabold">Acessível para quem lê pouco</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["56 px", "Altura mínima de qualquer botão no app da diarista."],
              ["17 px", "Menor letra no app da diarista. 15 px só em legendas do cliente."],
              ["4,5:1", "Contraste mínimo de texto. Todas as cores foram conferidas."],
              ["1", "Uma tarefa por tela, com um botão principal."],
              ["Ouvir", "Toda tela pode ser lida em voz alta."],
              ["Ícone + nome", "Nenhum ícone aparece sem a palavra."],
            ].map(([big, text]) => (
              <div key={big} className="rounded-2xl bg-night/25 p-4">
                <strong className="block font-display text-[30px] font-extrabold text-sol">{big}</strong>
                <span className="text-[17px]">{text}</span>
              </div>
            ))}
          </div>
        </section>
        <Link to="/" className="min-h-14 text-[18px] font-extrabold text-primary underline">Voltar para o início</Link>
      </div>
    </main>
  );
}
