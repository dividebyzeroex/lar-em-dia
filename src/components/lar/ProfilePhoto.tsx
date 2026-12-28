// Foto de perfil: escolher, ajustar no quadro, guardar e tirar. A mesma peça serve à diarista e à cliente.
import { Link } from "@tanstack/react-router";
import { Camera, ChevronRight, Minus, Plus } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { toast } from "sonner";
import { Avatar, Button, Sheet } from "@/components/lar/ui";
import { clampFrame, clientPhotoOf, cutPhoto, firstFrame, frameSize, MAX_ZOOM, myPhoto, photoOf, removeProfilePhoto, saveProfilePhoto, zoomFrame, type Frame, type PhotoSide } from "@/lib/photo";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const WHO_SEES: Record<PhotoSide, string> = {
  diarista: "Aparece na sua página e para as clientes. Qualquer pessoa pode ver.",
  cliente: "Só a diarista que você escolher vê, até o dia seguinte da faxina, e a equipe do Lustrei.",
};

/** A minha foto. undefined enquanto carrega ou se não deu para saber. */
export function useMyPhoto(side: PhotoSide): [string | null | undefined, () => void] {
  const { mode } = useStore();
  const [photo, setPhoto] = useState<string | null | undefined>(undefined);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let alive = true;
    if (mode === "demo") return;
    void myPhoto(side).then((url) => {
      if (alive) setPhoto(url);
    });
    return () => {
      alive = false;
    };
  }, [side, mode, round]);
  return [photo, () => setRound((value) => value + 1)];
}

export function ProfilePhoto({ side, name, light = false, verified = false }: { side: PhotoSide; name: string; /** Sobre fundo escuro. */ light?: boolean; verified?: boolean }) {
  const { mode } = useStore();
  const [photo, reload] = useMyPhoto(side);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<HTMLImageElement | null>(null);
  const [frame, setFrame] = useState<Frame>({ zoom: 1, x: 0, y: 0 });
  const input = useRef<HTMLInputElement>(null);

  const close = () => {
    if (busy) return;
    setOpen(false);
    setPicked(null);
  };

  // A foto escolhida ocupa memória: solta quando troca ou fecha.
  useEffect(() => () => (picked ? URL.revokeObjectURL(picked.src) : undefined), [picked]);

  const pick = (file: File | undefined) => {
    if (!file) return;
    const image = new Image();
    image.onload = () => {
      if (Math.min(image.naturalWidth, image.naturalHeight) < 160) return void toast.error("Essa foto é pequena demais. Escolha outra.");
      setFrame(firstFrame(image.naturalWidth, image.naturalHeight));
      setPicked(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(image.src);
      toast.error("Não conseguimos abrir essa foto. Escolha outra.");
    };
    image.src = URL.createObjectURL(file);
  };

  const finish = (error: string | null, done: string) => {
    setBusy(false);
    if (error) return void toast.error(error);
    toast.success(done);
    setOpen(false);
    setPicked(null);
    reload();
  };

  const save = async () => {
    if (!picked) return;
    if (mode === "demo") return void toast("Isto é uma demonstração. A foto não foi guardada.");
    setBusy(true);
    let image = "";
    try {
      image = cutPhoto(picked, frame);
    } catch {
      return finish("Não conseguimos preparar essa foto. Escolha outra.", "");
    }
    finish(await saveProfilePhoto(side, image), "Foto guardada.");
  };

  const remove = async () => {
    if (!window.confirm("Tirar a sua foto?")) return;
    setBusy(true);
    finish(await removeProfilePhoto(side), "Foto tirada.");
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={photo ? "Trocar minha foto" : "Colocar minha foto"} className="relative shrink-0 rounded-full transition active:scale-[0.97]">
        <Avatar initial={name.slice(0, 1)} name={name} photo={photo} size="md" verified={verified} tone={light ? "manga" : "turquoise"} />
        <span className={cn("absolute -bottom-1.5 -right-1.5 flex size-8 items-center justify-center rounded-full border-2", light ? "border-brand-deep bg-card text-primary" : "border-card bg-primary text-primary-foreground")}>
          <Camera className="size-4" aria-hidden="true" />
        </span>
      </button>

      <Sheet open={open} title={picked ? "Ajuste a foto" : "Minha foto"} onClose={close}>
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            pick(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        {picked ? (
          <div className="flex flex-col gap-4">
            <Cropper image={picked} frame={frame} onFrame={setFrame} />
            <Button variant="success" sending={busy} onClick={() => void save()}>
              Usar esta foto
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => input.current?.click()}>
              Escolher outra
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-4">
              <Avatar initial={name.slice(0, 1)} name={name} photo={photo} size="lg" tone="turquoise" />
              <p className="text-[17px]">Use uma foto só sua, com o rosto bem visível.</p>
            </div>
            <p className="rounded-2xl bg-foam p-4 text-[16px] font-bold">{WHO_SEES[side]}</p>
            <Button icon={<Camera className="size-5" aria-hidden="true" />} disabled={busy} onClick={() => input.current?.click()}>
              {photo ? "Trocar foto" : "Escolher foto"}
            </Button>
            {photo ? (
              <button type="button" disabled={busy} onClick={() => void remove()} className="min-h-12 text-[17px] font-extrabold text-error disabled:opacity-50">
                Tirar minha foto
              </button>
            ) : null}
          </div>
        )}
      </Sheet>
    </>
  );
}

/** Quadro redondo: arrasta para acertar o rosto e aproxima nos botões ou na barra. */
function Cropper({ image, frame, onFrame }: { image: HTMLImageElement; frame: Frame; onFrame: (frame: Frame) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; y: number; frame: Frame } | null>(null);
  const { naturalWidth: width, naturalHeight: height } = image;
  const size = frameSize(width, height, frame.zoom);
  const zoom = (value: number) => onFrame(zoomFrame(width, height, frame, Math.min(MAX_ZOOM, Math.max(1, value))));

  const move = (event: PointerEvent) => {
    if (!from.current || !box.current) return;
    const side = box.current.clientWidth;
    onFrame(clampFrame(width, height, { ...from.current.frame, x: from.current.frame.x + (event.clientX - from.current.x) / side, y: from.current.frame.y + (event.clientY - from.current.y) / side }));
  };
  const keys = (event: KeyboardEvent) => {
    const step = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05] }[event.key];
    if (!step) return;
    event.preventDefault();
    onFrame(clampFrame(width, height, { ...frame, x: frame.x + step[0]!, y: frame.y + step[1]! }));
  };
  const zoomButton = "flex size-12 shrink-0 items-center justify-center rounded-full border-2 border-mist text-primary disabled:opacity-40";

  return (
    <div className="flex flex-col items-center gap-4">
      <p className="text-center text-[17px] font-bold text-stone">Arraste a foto até o rosto ficar no meio.</p>
      <div
        ref={box}
        role="group"
        tabIndex={0}
        aria-label="Posição da foto. Arraste ou use as setas."
        onKeyDown={keys}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          from.current = { x: event.clientX, y: event.clientY, frame };
        }}
        onPointerMove={move}
        onPointerUp={() => (from.current = null)}
        onPointerCancel={() => (from.current = null)}
        className="relative aspect-square w-full max-w-[272px] cursor-grab touch-none select-none overflow-hidden rounded-full bg-mist"
      >
        <img src={image.src} alt="Sua foto no quadro" draggable={false} className="pointer-events-none absolute max-w-none" style={{ width: `${size.w * 100}%`, height: `${size.h * 100}%`, left: `${frame.x * 100}%`, top: `${frame.y * 100}%` }} />
      </div>
      <div className="flex w-full items-center gap-3">
        <button type="button" aria-label="Afastar" disabled={frame.zoom <= 1} onClick={() => zoom(frame.zoom - 0.25)} className={zoomButton}>
          <Minus className="size-5" aria-hidden="true" />
        </button>
        <input type="range" min={1} max={MAX_ZOOM} step={0.05} value={frame.zoom} onChange={(event) => zoom(Number(event.target.value))} aria-label="Aproximar a foto" className="h-12 min-w-0 flex-1 accent-primary" />
        <button type="button" aria-label="Aproximar" disabled={frame.zoom >= MAX_ZOOM} onClick={() => zoom(frame.zoom + 0.25)} className={zoomButton}>
          <Plus className="size-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** Lembrete na tela de hoje, enquanto a diarista não coloca a foto. */
export function PhotoNudge({ photo }: { photo: string | null | undefined }) {
  const { mode } = useStore();
  if (mode !== "live" || photo !== null) return null;
  return (
    <Link to="/diarista/eu" className="flex items-center gap-3 rounded-3xl border-2 border-primary bg-card p-4">
      <Camera className="size-8 shrink-0 text-primary" aria-hidden="true" />
      <span className="flex-1">
        <span className="block text-[18px] font-extrabold">Coloque a sua foto</span>
        <span className="block text-[16px] font-bold text-stone">A cliente vê quem vai à casa dela</span>
      </span>
      <ChevronRight className="size-6 text-stone" aria-hidden="true" />
    </Link>
  );
}

/** Foto da cliente na faxina, para a diarista reconhecer quem vai abrir a porta. */
export function useClientPhoto(job: string | null): string | null {
  const { mode } = useStore();
  const [photo, setPhoto] = useState<string | null>(null);
  useEffect(() => {
    setPhoto(null);
    if (!job || mode !== "live") return;
    let alive = true;
    void clientPhotoOf(job).then((url) => {
      if (alive) setPhoto(url);
    });
    return () => {
      alive = false;
    };
  }, [job, mode]);
  return photo;
}

/** Painel: ver a foto e tirar, se não puder ficar. */
export function AdminPhoto({ side, user, name }: { side: PhotoSide; user: string; name: string }) {
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    void photoOf(side, user).then((url) => {
      if (alive) setPhoto(url);
    });
    return () => {
      alive = false;
    };
  }, [side, user]);
  if (!photo) return null;
  const remove = async () => {
    if (!window.confirm(`Tirar a foto de ${name}? Ela pode colocar outra depois.`)) return;
    setBusy(true);
    const error = await removeProfilePhoto(side, user);
    setBusy(false);
    if (error) return void toast.error(error);
    toast.success("Foto tirada.");
    setPhoto(null);
  };
  return (
    <div className="col-span-full flex items-center gap-4">
      <Avatar initial={name.slice(0, 1)} name={name} photo={photo} size="lg" />
      <button type="button" disabled={busy} onClick={() => void remove()} className="min-h-11 rounded-full border-2 border-error bg-card px-4 text-[15px] font-extrabold text-error disabled:opacity-50">
        Tirar a foto
      </button>
    </div>
  );
}
