import QRCode from "qrcode";
import { QrCode } from "lucide-react";
import { useEffect, useState } from "react";
import { buildPixPayload, formatBRL, normalizePixKey, type PixKeyType } from "@/lib/model";
import { cn } from "@/lib/utils";
import { CopyButton } from "./ui";

export function PixPaymentCard({
  pixKey,
  pixKeyType = "email",
  amount,
  name,
  city,
  client = false,
  caption,
  demo = false,
}: {
  pixKey: string;
  pixKeyType?: PixKeyType;
  amount: number;
  name: string;
  city?: string;
  client?: boolean;
  caption?: string;
  demo?: boolean;
}) {
  const payload = buildPixPayload(normalizePixKey(pixKey, pixKeyType), amount, name, city);
  const [src, setSrc] = useState("");

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(payload, { width: 240, margin: 1, color: { dark: "#10302D", light: "#FFFFFF" } })
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch(() => {
        if (active) setSrc("");
      });
    return () => {
      active = false;
    };
  }, [payload]);

  return (
    <div className="card-lar flex flex-col items-center gap-4 border-2 border-brand p-5 text-center">
      <div className="flex items-center gap-2 text-[17px] font-extrabold text-brand">
        <QrCode className="size-6" aria-hidden="true" />
        {demo ? "Pix de exemplo" : "Pagar com Pix"}
      </div>
      {src ? (
        <img src={src} alt={`QR code Pix de ${formatBRL(amount)} para ${name}`} className="size-52 rounded-2xl bg-card" />
      ) : (
        <div className="flex size-52 items-center justify-center rounded-2xl bg-brand-pale px-6 text-[17px] font-bold text-brand">
          Gerando QR code…
        </div>
      )}
      <div className="font-display text-[40px] font-extrabold leading-none text-brand">{formatBRL(amount)}</div>
      <p className={cn("font-semibold text-stone", client ? "text-[16px]" : "text-[17px]")}>
        {caption ?? "Pix direto para a sua conta. Sem taxa."}
      </p>
      <div className="w-full rounded-2xl bg-foam p-3 text-left">
        <span className="mb-1 block text-[15px] font-extrabold text-stone">Pix copia e cola{demo ? " · exemplo" : ""}</span>
        <code className="block break-all text-[14px] leading-5 text-foreground">{payload}</code>
      </div>
      <CopyButton value={payload} label="Copiar código Pix" client={client} />
      {demo ? (
        <p className={client ? "text-[15px] font-bold text-warning" : "text-[17px] font-bold text-warning"}>
          Nenhum pagamento real acontece nesta demonstração.
        </p>
      ) : (
        <p className={cn("font-semibold text-stone", client ? "text-[14px]" : "text-[15px]")}>
          Chave: {pixKey} · confira o nome {name.split(" ")[0]} no app do banco antes de pagar.
        </p>
      )}
    </div>
  );
}
