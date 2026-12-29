# Faxina para hoje: desenho

Estado: aprovado pelo João em 29/12, que pediu o botão na página inicial e a publicação, já ligada.

Como ficou, onde difere do texto abaixo:
- Endereço: /faxina-express. Diarista: /diarista/express/<id>. Banco: migrações 20261229155900 e 20261229160000.
- A busca fica em tabelas próprias (`express_searches`, `express_offers`) até fechar; o fechamento cria o pedido e usa
  `accept_bid`. Assim nenhum pedido sem telefone entra em `booking_requests`.
- Tamanho da casa: o preço vale até 2 quartos e 1 banheiro. Maior que isso, a diarista confirma outro valor antes.
- Terminar até as 20h faz a Básica fechar às 12h45 e a Pesada às 10h45.
- Bairro: do último pedido ou escolhido na hora. Localização do celular ficou de fora.
- O aceite vale 20 minutos. Sem e-mail da cliente antes de fechar, ela precisa manter a tela aberta.
- Mudança do João em 29/12: deixou de ser só para o mesmo dia. É o pedido ultrarrápido: tipo, dia (hoje a 14 dias) e a
  primeira que aceita. Buscas das 7h às 21h30; aceite vale 6 horas para outro dia; "me avise por e-mail" para quem sai.
- Limites: 3 buscas por hora por conexão, 15 por hora no total, 6 chamadas por dia para cada diarista.

## Para quê
Dar à cliente um jeito rápido e bonito de conseguir uma diarista para o mesmo dia, com a espera viva
(nuvem de diaristas) e o preço à vista antes de fechar.

O que o João decidiu: sempre para o mesmo dia; a cliente escolhe o tipo; nomes das diaristas em órbita e "Procurando diaristas"; a primeira que aceita aparece com o nome; o preço aparece junto do
aceite; a cliente confirma com um toque; só então abre o contato para combinar detalhes.

## Objetivos, limites e o que seria fracasso
- Objetivo: a cliente vê um nome e um preço em minutos, sem preencher o pedido longo.
- Fora desta etapa: outras cidades, pagamento pelo site, empresas, mapa, rastreio.
- Fracasso: nuvem que mostra gente que não foi chamada; vínculo sem preço; telefone ou endereço
  liberado antes da confirmação; cliente esperando sem saber que ninguém vem.

## Caminhos considerados
1. **Tela nova sobre o motor atual (escolhido).** O pedido para hoje já existe (`same_day`), com aviso para
   todas, resposta com preço (`place_bid`) e fechamento (`accept_bid`). Só muda a experiência. Menos risco.
2. Sistema separado de chamada instantânea. Mais liberdade, mas duplica regras de bloqueio, limite semanal,
   agenda, cancelamento e e-mails.
3. Só enfeitar a tela de espera atual. Mais barato, mas mantém o pedido longo, onde as pessoas desistem.

## Como funciona
### Cliente
1. Botão "Faxina para hoje" na página inicial, logo abaixo de "Pedir faxina". Aparece das 7h às 14h
   (São Paulo). Fora disso, some; "Pedir faxina" continua.
2. Tela cheia escura com dois botões: Básica (tipo `padrao`) e Pesada (`pesada`). Um toque já começa a busca
   (decisão do João em 29/12: a menor seleção possível). O bairro vem do último pedido ou da localização,
   se a cliente permitir; sem nenhum dos dois, é a única pergunta antes da busca. A pesada some quando não
   terminaria até as 20h, contando a chegada mais `service_types.hours`.
3. Procurando: os nomes das diaristas giram em três órbitas, como elétrons em volta de um núcleo
   (decisão do João), com rastro de luz e profundidade. Só entram diaristas ativas, que fazem o tipo,
   atendem o bairro, têm o dia livre e não estão bloqueadas. Até 9 nomes por vez, em rodízio se houver
   mais. Com menos de 3, a tela diz isso em palavras. Com "reduzir movimento", as órbitas ficam paradas.
4. Primeiro aceite: o nome sai da órbita, vai ao centro e cresce. Cartão com nome, foto, preço, hora de chegada, nota e
   selo, se houver. Botões "Fechar com a Maria" e "Esperar outra". Esperar não dispensa a Maria: ela fica
   na lista e outras entram abaixo.
5. Fechar pede nome, WhatsApp e endereço completo, já preenchidos para quem voltou. Então abre o WhatsApp das duas.
   Consequência: a busca sai antes de haver telefone. O pedido fica num estado provisório, a diarista vê
   "cliente ainda não confirmou", há uma busca por vez por aparelho e o aceite vale 5 minutos.
   Telefone bloqueado e limite semanal são conferidos no fechamento.
   ABERTO, para o João: como tratar o tamanho da casa, que muda o preço e não é mais perguntado antes.
6. Sem aceite em 10 minutos: "Ainda ninguém aceitou", com "Continuar esperando" ou "Marcar para amanhã".
   A busca segue até uma hora antes do último horário possível. A cliente pode sair da tela: o e-mail de
   primeira resposta, que já existe, avisa.

### Diarista
1. Aviso "Faxina para hoje: você pode ir?" (já existe). Quem não tem aviso recebe e-mail em cerca de 1 minuto.
2. A tela mostra tipo e bairro, o preço dela já preenchido (ajusta com + e -) e "Chego às", com três
   horários possíveis. Botão "Aceitar por R$ 220". Nunca aceita sem ver o preço.
3. Depois: "Esperando a cliente confirmar". Se a cliente fechar com outra, ela é avisada e o dia continua livre.
4. O preço mínimo por tipo continua valendo.

## Regras
- Contato e endereço só depois da confirmação da cliente.
- Dia, limite semanal e bloqueios: as mesmas checagens de hoje, refeitas no fechamento.
- Um pedido para hoje aberto por telefone.
- Liga e desliga no painel. Começa desligado; o João testa por um endereço próprio.
- Contagem de passos: abriu, chamou, primeira aceitou, fechou, ninguém aceitou.

## O que muda por dentro
- Banco: hora de chegada na resposta (`bids.arrive_at`), marca de pedido expresso em `booking_requests`,
  função que lista a nuvem usando as mesmas condições de `push_targets_for_request` mais o bairro
  (`free_pros` recusa a data de hoje, por isso não serve), chave do painel e passos novos em `count_step`.
  `accept_bid` passa a usar a hora de chegada no início e no fim da faxina.
- Site: rota nova da cliente, cartão de aceite, tela da diarista com "Chego às". A tela consulta a cada
  3 segundos enquanto está aberta (hoje são 12).
- Testes: ninguém aceita, duas aceitam juntas, cliente fecha depois de a diarista ocupar o dia, diarista
  retira o aceite, horário limite, cidade fora de São Paulo, celular sem conexão.

## Antes de divulgar
Em 29/12, 39 diaristas ativas em São Paulo, 5 com avisos no celular, 14 com preço confirmado e 2 com foto.
Meta sugerida para abrir ao público: 20 com avisos ligados. A decisão de ligar é do João.

## Escolhas minhas, para o João corrigir
Horário das 7h às 14h; 10 minutos até o aviso; término até as 20h; até 9 nomes em órbita; aceite vale 5 minutos; meta de 20 com avisos.

## Rastreio da busca (aprovado pelo João em 29/12)
Problema: o e-mail era opcional, e quem saía da tela sumia. Duas opções: pedir o contato antes ou depois de chamar.
Escolhida: antes (WhatsApp e e-mail), porque nenhuma busca fica sem dono; o custo é um passo a mais.
- Aviso por e-mail e no celular a cada diarista que aceita com a tela fechada, até 3 por busca, mais a confirmação de valor.
- Um lembrete antes de a proposta vencer, das 7h às 22h, e um aviso quando a busca acaba sem fechar.
- Na página inicial, a busca aberta aparece no mesmo celular.
- No painel, contato de cada busca e destaque para quem recebeu proposta e não respondeu.
- Fora: WhatsApp automático. O contato de busca que não fechou some em 30 dias.
