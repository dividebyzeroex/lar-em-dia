// Fotos do antes e depois. A diarista envia no dia; a cliente vê e pode apagar.
import { Camera, Loader2, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { listPhotos, removePhoto, sendPhoto, type JobPhoto, type PhotoOwner } from "@/lib/home";
import { cn } from "@/lib/utils";

const MAX = 4;
const LABEL = { antes: "Antes", depois: "Depois" } as const;

export function JobPhotos({ owner, count, canAdd = false }: { owner: PhotoOwner; count: number; canAdd?: boolean }) {
  const [photos, setPhotos] = useState<JobPhoto[]>([]);
  const [sending, setSending] = useState<JobPhoto["moment"] | null>(null);
  const key = "job" in owner ? owner.job : owner.request;
  const mine = "job" in owner;

  const load = useCallback(async () => setPhotos(await listPhotos(mine ? { job: key } : { request: key })), [key, mine]);
  useEffect(() => {
    if (count > 0) void load();
  }, [count, load]);

  const add = async (moment: JobPhoto["moment"], file: File | undefined) => {
    if (!file) return;
    setSending(moment);
    const result = await sendPhoto(key, moment, file);
    if (!result.ok) toast.error(result.error);
    else await load();
    setSending(null);
  };

  const remove = async (photo: JobPhoto) => {
    if (!window.confirm("Apagar esta foto?")) return;
    const result = await removePhoto(owner, photo.id);
    if (!result.ok) return void toast.error(result.error);
    setPhotos((list) => list.filter((item) => item.id !== photo.id));
  };

  return (
    <div className="flex flex-col gap-4">
      {(["antes", "depois"] as const).map((moment) => {
        const items = photos.filter((photo) => photo.moment === moment);
        if (!canAdd && items.length === 0) return null;
        return (
          <div key={moment} className="flex flex-col gap-2">
            <h4 className="text-[17px] font-extrabold">{LABEL[moment]}</h4>
            <div className="grid grid-cols-2 gap-2">
              {items.map((photo, index) => (
                <div key={photo.id} className="relative">
                  <a href={photo.url} target="_blank" rel="noopener noreferrer">
                    <img src={photo.url} alt={`Foto ${index + 1}, ${LABEL[moment].toLowerCase()} da faxina`} loading="lazy" className="aspect-square w-full rounded-2xl bg-mist object-cover" />
                  </a>
                  <button type="button" aria-label="Apagar esta foto" onClick={() => void remove(photo)} className="absolute right-1 top-1 flex size-11 items-center justify-center rounded-full bg-card/90 text-error-deep">
                    <Trash2 className="size-5" aria-hidden="true" />
                  </button>
                </div>
              ))}
              {canAdd && items.length < MAX ? (
                <label className={cn("flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-primary bg-foam p-2 text-center text-[16px] font-extrabold text-primary focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary", sending && "pointer-events-none opacity-60")}>
                  {sending === moment ? <Loader2 className="size-8 animate-spin" aria-hidden="true" /> : <Camera className="size-8" aria-hidden="true" />}
                  {sending === moment ? "Enviando..." : "Tirar foto"}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="sr-only"
                    aria-label={`Tirar foto de ${LABEL[moment].toLowerCase()}`}
                    disabled={sending !== null}
                    onChange={(event) => {
                      void add(moment, event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                </label>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
