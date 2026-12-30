// Lembretes do fim da tarde (cron da Vercel, 18h de Brasília):
// - véspera: diarista confirma a faxina de amanhã e a cliente confirma que vai estar em casa;
// - depois da faxina: diarista marca se recebeu o Pix e a cliente diz se a faxina aconteceu.
// Cada aviso sai uma vez só (push_log), então pode rodar de novo sem repetir.
import { env, fail, json, supabaseRest } from "./_lib.js";
import { sweepPhotos } from "./fotos.js";
import { sweepProfilePhotos } from "./_perfil.js";
import { firstTime, send, subsOfProfiles, subsWatching } from "./push.js";

interface Tomorrow {
  id: string;
  owner: string;
  request_id: string | null;
  client_name: string;
  pro_name: string;
  start_time: string;
  status: "esperando" | "confirmada";
  client_confirmed: boolean;
}

interface Unpaid {
  id: string;
  owner: string;
  request_id: string | null;
  client_name: string;
  pro_name: string;
  date: string;
  client_report: "feita" | "nao_veio" | null;
  /** A cliente já pagou no app: a diarista não cobra ninguém. */
  pago_app?: boolean;
}

const first = (name: string) => name.trim().split(/\s+/)[0] ?? "";

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) return fail("sem acesso", 401);
  if (!env.serviceKey) return fail("não configurado", 503);

  const data = await supabaseRest<{ tomorrow: Tomorrow[]; unpaid: Unpaid[] }>("rpc/job_reminders", { method: "POST", body: "{}" });
  const result = { vespera_diarista: 0, vespera_cliente: 0, pagamento_diarista: 0, como_foi_cliente: 0 };

  for (const job of data.tomorrow ?? []) {
    try {
      const time = job.start_time.slice(0, 5);
      if (await firstTime("vespera_pro", job.id)) {
        result.vespera_diarista += await send(await subsOfProfiles([job.owner]), {
          title: `Amanhã às ${time}: faxina para ${first(job.client_name)}`,
          body: job.status === "esperando" ? "Toque para confirmar que você vai e avisar a cliente." : "Você já confirmou. Boa faxina!",
          url: `/diarista/faxina/${job.id}`,
          tag: `vespera-${job.id}`,
        });
      }
      if (job.request_id && !job.client_confirmed && (await firstTime("vespera_cliente", job.id))) {
        result.vespera_cliente += await send(await subsWatching(job.request_id), {
          title: `Amanhã às ${time}: faxina com ${job.pro_name}`,
          body: "Toque para confirmar que a diarista vai conseguir entrar.",
          url: `/pedido/${job.request_id}`,
          tag: `vespera-cliente-${job.id}`,
        });
      }
    } catch (error) {
      console.error("[lembretes] véspera", job.id, error);
    }
  }

  for (const job of data.unpaid ?? []) {
    try {
      if (!job.pago_app && (await firstTime("pagar", job.id))) {
        result.pagamento_diarista += await send(await subsOfProfiles([job.owner]), {
          title: `Recebeu o Pix de ${first(job.client_name)}?`,
          body: "Toque e marque como paga. Se a faxina não aconteceu, avise no app.",
          url: `/diarista/faxina/${job.id}`,
          tag: `pagar-${job.id}`,
        });
      }
      if (job.request_id && !job.client_report && (await firstTime("como_foi", job.id))) {
        result.como_foi_cliente += await send(await subsWatching(job.request_id), {
          title: `A faxina com ${job.pro_name} aconteceu?`,
          body: "Toque para responder. Leva um segundo.",
          url: `/pedido/${job.request_id}`,
          tag: `como-foi-${job.id}`,
        });
      }
    } catch (error) {
      console.error("[lembretes] pagamento", job.id, error);
    }
  }

  // Fotos com mais de 30 dias saem do armazenamento.
  const fotos = await sweepPhotos().catch((error) => {
    console.error("[lembretes] fotos", error);
    return 0;
  });
  const perfis = await sweepProfilePhotos().catch((error) => {
    console.error("[lembretes] fotos de perfil", error);
    return 0;
  });

  return json({ fotos_apagadas: fotos + perfis, faxinas_amanha: data.tomorrow?.length ?? 0, sem_pagamento: data.unpaid?.length ?? 0, ...result });
}
