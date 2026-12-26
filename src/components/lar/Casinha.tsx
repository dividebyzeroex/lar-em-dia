// A casinha do pedido: vai se montando com o que a pessoa conta. Quem lê pouco confere pelo desenho.
import type { ReactNode } from "react";
import type { HouseDetails } from "@/lib/model";
import type { Answers } from "@/lib/serviceDetails";
import { cn } from "@/lib/utils";

type Room = "cozinha" | "sala" | "banheiro" | "quarto";

const WALL: Record<Room, string> = {
  cozinha: "var(--sol-claro)",
  sala: "var(--manga-clara)",
  banheiro: "var(--turquesa-suave)",
  quarto: "var(--goiaba-clara)",
};

/** Cada móvel é desenhado sobre o chão do cômodo: o ponto 0,0 é o meio do chão. */
const FURNITURE: Record<Room, ReactNode> = {
  cozinha: (
    <>
      <rect x="-13" y="-22" width="26" height="22" rx="3" fill="var(--card)" stroke="var(--pedra)" strokeWidth="1.5" />
      <rect x="-9" y="-14" width="18" height="10" rx="2" fill="var(--noite)" />
      <circle cx="-7" cy="-18" r="1.6" fill="var(--manga)" />
      <circle cx="0" cy="-18" r="1.6" fill="var(--manga)" />
      <circle cx="7" cy="-18" r="1.6" fill="var(--manga)" />
      <path d="M-7-29H7v5a2 2 0 0 1-2 2H-5a2 2 0 0 1-2-2zM-10-28h20" fill="var(--goiaba)" stroke="var(--goiaba)" strokeWidth="2" strokeLinecap="round" />
      <path d="M-6-31a6 4 0 0 1 12 0z" fill="var(--goiaba-escura)" />
    </>
  ),
  sala: (
    <>
      <rect x="-14" y="-20" width="28" height="15" rx="5" fill="var(--manga)" />
      <rect x="-18" y="-13" width="7" height="12" rx="3.5" fill="var(--manga-escura)" />
      <rect x="11" y="-13" width="7" height="12" rx="3.5" fill="var(--manga-escura)" />
      <rect x="-12" y="-9" width="24" height="8" rx="2.5" fill="var(--manga-escura)" />
    </>
  ),
  banheiro: (
    <>
      <path d="M-13-13v-11a4 4 0 0 1 8 0" fill="none" stroke="var(--pedra)" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M-17-14h34v3a10 10 0 0 1-10 10h-14a10 10 0 0 1-10-10z" fill="var(--card)" stroke="var(--turquesa)" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="2" cy="-17" r="4" fill="var(--turquesa-clara)" />
      <circle cx="9" cy="-16" r="3" fill="var(--turquesa-clara)" />
    </>
  ),
  quarto: (
    <>
      <rect x="-18" y="-22" width="4" height="22" rx="2" fill="var(--turquesa-escura)" />
      <rect x="14" y="-12" width="4" height="12" rx="2" fill="var(--turquesa-escura)" />
      <rect x="-15" y="-11" width="30" height="7" rx="2" fill="var(--turquesa)" />
      <rect x="-13" y="-16" width="10" height="6" rx="3" fill="var(--card)" />
      <path d="M-3-15h13a5 5 0 0 1 5 5v2H-3z" fill="var(--goiaba)" />
    </>
  ),
};

const star = (x: number, y: number, r: number) => `M${x} ${y - r}l${r * 0.3} ${r * 0.7} ${r * 0.7} ${r * 0.3}-${r * 0.7} ${r * 0.3}-${r * 0.3} ${r * 0.7}-${r * 0.3}-${r * 0.7}-${r * 0.7}-${r * 0.3} ${r * 0.7}-${r * 0.3}z`;

const GROUND = 150;
const MIDDLE = 180;

export function Casinha({ house, answers, bathroomsOnly = false, className }: { house: HouseDetails; answers: Answers; bathroomsOnly?: boolean; className?: string }) {
  const place = answers.lugar?.[0] ?? (answers.festa?.[0] === "No apartamento" ? "Apartamento" : "");
  const flat = place === "Apartamento";
  const other = place === "Outro lugar" || answers.festa?.[0] === "No salão";
  const state = answers.estado?.[0] ?? "";
  const supplies = answers.produtos?.[0] ?? "";
  const pets = answers.bichos ?? [];

  const make = (kind: Room, n: number) => Array.from({ length: n }, (_, index) => ({ kind, id: `${kind}-${index}` }));
  const shared = [...make("cozinha", 1), ...(bathroomsOnly ? [] : make("sala", house.livingRooms)), ...make("banheiro", house.bathrooms)];
  const bedrooms = bathroomsOnly ? [] : make("quarto", house.bedrooms);
  const all = [...shared, ...bedrooms];

  // Casa com escada: quartos em cima. Casa grande também sobe, para os cômodos não ficarem espremidos.
  const stairs = place === "Casa com escada";
  const half = Math.ceil(all.length / 2);
  const rows = stairs ? [bedrooms, shared] : all.length > 7 ? [all.slice(half), all.slice(0, half)] : [all];
  const columns = Math.max(...rows.map((row) => row.length));
  const inner = Math.min(222, Math.max(96, columns * 42));
  const tall = rows.length > 1 ? 41 : 50;
  const wide = inner + 10;
  const left = MIDDLE - wide / 2;
  const below = flat ? 20 : 0;
  const bodyTop = GROUND - below - rows.length * (tall + 3) - 5;
  const scale = Math.min(1, (inner / columns - 4) / 37, (tall - 4) / 33);

  return (
    <svg className={cn("block w-full", className)} viewBox="0 0 360 168" aria-hidden="true" focusable="false">
      <circle cx="322" cy="30" r="15" fill="var(--sol)" />
      <rect x="0" y={GROUND} width="360" height="18" fill="var(--turquesa-suave)" />

      {flat ? (
        <>
          <rect x={left - 6} y={bodyTop - 25} width={wide + 12} height={GROUND - bodyTop + 25} rx="6" fill="var(--turquesa)" />
          <rect x={left - 12} y={bodyTop - 30} width={wide + 24} height="8" rx="4" fill="var(--turquesa-escura)" />
          {Array.from({ length: Math.floor(wide / 24) }, (_, index) => {
            const x = left + (wide - Math.floor(wide / 24) * 24) / 2 + index * 24 + 6;
            return (
              <g key={index} fill="var(--turquesa-clara)" opacity=".55">
                <rect x={x} y={bodyTop - 17} width="12" height="11" rx="2" />
                <rect x={x} y={GROUND - 15} width="12" height="11" rx="2" />
              </g>
            );
          })}
        </>
      ) : other ? (
        <>
          <rect x={left - 4} y={bodyTop - 14} width={wide + 8} height="18" rx="5" fill="var(--turquesa)" />
          <path d={`M${left - 8} ${bodyTop}h${wide + 16}v5a4 4 0 0 1-4 4h-${wide + 8}a4 4 0 0 1-4-4z`} fill="var(--manga)" />
        </>
      ) : (
        <>
          <rect x={left + wide * 0.72} y={bodyTop - 34} width="13" height="26" rx="2" fill="var(--turquesa-escura)" />
          <path d={`M${left - 10} ${bodyTop + 3} ${MIDDLE} ${bodyTop - 36} ${left + wide + 10} ${bodyTop + 3}z`} fill="var(--turquesa)" stroke="var(--turquesa)" strokeWidth="7" strokeLinejoin="round" />
        </>
      )}

      <rect x={left} y={bodyTop} width={wide} height={rows.length * (tall + 3) + 5} rx="5" fill="var(--card)" />
      {rows.map((row, floor) =>
        row.map((room, index) => {
          const w = inner / row.length;
          const x = left + 5 + index * w;
          const y = bodyTop + 4 + floor * (tall + 3);
          return (
            <g key={room.id} className="casinha-move" style={{ transform: `translate(${x}px, ${y}px)` }}>
              <g className="casinha-pop">
                <rect x="1.5" y="0" width={w - 3} height={tall} rx="3" fill={WALL[room.kind]} />
                <g transform={`translate(${w / 2} ${tall}) scale(${scale})`}>{FURNITURE[room.kind]}</g>
                {state === "Bem suja" || (state === "Sem faxina há um tempo" && index % 2 === 0) ? (
                  <g fill="var(--calor-texto)" opacity={state === "Bem suja" ? 0.5 : 0.3}>
                    <circle cx={w * 0.24} cy={tall * 0.2} r="3" />
                    <circle cx={w * 0.4} cy={tall * 0.13} r="1.8" />
                    <circle cx={w * 0.78} cy={tall * 0.26} r="2.4" />
                    {state === "Bem suja" ? <ellipse cx={w * 0.6} cy={tall - 2} rx={w * 0.22} ry="2.6" /> : null}
                  </g>
                ) : null}
              </g>
            </g>
          );
        }),
      )}
      {stairs && bedrooms.length === 0 ? <rect x={left + 6.5} y={bodyTop + 4} width={inner - 3} height={tall} rx="3" fill="var(--goiaba-clara)" /> : null}

      {state === "Em dia" ? (
        <g className="casinha-pop" fill="var(--sol)" stroke="var(--manga)" strokeWidth="1" strokeLinejoin="round">
          <path d={star(left - 20, bodyTop - 4, 11)} />
          <path d={star(left - 36, bodyTop + 16, 7)} />
          <path d={star(left + wide + 20, bodyTop + 4, 9)} />
        </g>
      ) : null}

      {supplies && supplies !== "Não tenho" ? (
        <g key="balde" className="casinha-pop">
          <path d="M20 128h24l-4 22H24z" fill="var(--goiaba)" />
          <path d="M20 128c0-15 24-15 24 0" fill="none" stroke="var(--noite)" strokeWidth="2" />
          <circle cx="27" cy="126" r="5" fill="var(--card)" />
          <circle cx="35" cy="124" r="6" fill="var(--card)" />
        </g>
      ) : supplies ? (
        <path key="sem" className="casinha-pop" d="M20 128h24l-4 22H24zM20 128c0-15 24-15 24 0" fill="none" stroke="var(--pedra)" strokeWidth="2" strokeDasharray="4 4" />
      ) : null}
      {supplies === "Tenho tudo" ? (
        <g className="casinha-pop">
          <path d="M10 82v46" stroke="var(--manga-escura)" strokeWidth="4" strokeLinecap="round" />
          <path d="M5 128h10l4 22H1z" fill="var(--sol)" />
          <path d="M6 137v12M10 137v12M14 137v12" stroke="var(--manga)" strokeWidth="1.5" />
        </g>
      ) : null}

      {pets.includes("Cachorro") ? (
        <g className="casinha-pop">
          <path d="M306 150v-13a7 7 0 0 1 7-7h9v20h-4v-8h-7v8z" fill="var(--manga-escura)" />
          <path d="M306 136c-5-1-7-5-6-10" fill="none" stroke="var(--manga-escura)" strokeWidth="3.5" strokeLinecap="round" />
          <rect x="316" y="118" width="17" height="15" rx="6" fill="var(--manga-escura)" />
          <path d="M317 118c-5 1-6 7-4 12 4 0 6-4 6-9z" fill="var(--calor-texto)" />
          <circle cx="325" cy="124" r="1.6" fill="var(--noite)" />
          <circle cx="332" cy="126" r="2.2" fill="var(--noite)" />
        </g>
      ) : null}
      {pets.includes("Gato") ? (
        <g className="casinha-pop">
          <path d="M338 150c-2-12 3-18 8-18s10 6 8 18z" fill="var(--noite)" />
          <path d="M338 131v-10l5 4h6l5-4v10a8 7 0 0 1-16 0z" fill="var(--noite)" />
          <path d="M354 148c6-2 5-9 1-11" fill="none" stroke="var(--noite)" strokeWidth="3" strokeLinecap="round" />
          <circle cx="343" cy="130" r="1.5" fill="var(--sol)" />
          <circle cx="349" cy="130" r="1.5" fill="var(--sol)" />
        </g>
      ) : null}
      {pets.includes("Outro bicho") ? (
        <g className="casinha-pop" transform={`translate(${left + wide * 0.24} ${flat ? bodyTop - 30 : other ? bodyTop - 14 : bodyTop - 18})`}>
          <path d="M-9-7a8 8 0 0 1 15-3l6 1-5 3a8 8 0 0 1-13 5l-7 2z" fill="var(--goiaba)" />
          <path d="M6-10l6 1-5 3z" fill="var(--sol)" />
          <circle cx="1" cy="-10" r="1.4" fill="var(--noite)" />
        </g>
      ) : null}
    </svg>
  );
}
