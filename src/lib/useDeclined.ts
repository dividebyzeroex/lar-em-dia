import { useEffect, useState } from "react";
import { declinedIds } from "./feedLabels";

/** Lista de recusadas que se atualiza quando a diarista recusa ou desfaz. */
export function useDeclined(): Set<string> {
  const [ids, setIds] = useState(() => declinedIds());
  useEffect(() => {
    const update = () => setIds(declinedIds());
    window.addEventListener("lustrei-recusadas", update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener("lustrei-recusadas", update);
      window.removeEventListener("storage", update);
    };
  }, []);
  return ids;
}
