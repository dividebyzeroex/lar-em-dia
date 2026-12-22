// Amigas e faxinas oferecidas, atualizadas quando algo muda nesta aba ou de tempos em tempos.
import { useCallback, useEffect, useState } from "react";
import { getFriends, type FriendsData } from "./friends";

export function useFriends(): FriendsData & { loading: boolean; reload: () => Promise<void> } {
  const [data, setData] = useState<FriendsData>({ friends: [], offers: [] });
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    setData(await getFriends());
    setLoading(false);
  }, []);
  useEffect(() => {
    void reload();
    const update = () => void reload();
    const timer = window.setInterval(update, 30_000);
    window.addEventListener("lustrei-amigas", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("lustrei-amigas", update);
    };
  }, [reload]);
  return { ...data, loading, reload };
}
