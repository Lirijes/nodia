import { useCallback, useEffect, useRef, useState } from "react";

type State<T> =
  | { key: string; status: "loading" }
  | { key: string; status: "ready"; data: T }
  | { key: string; status: "error"; error: unknown };

export type ApiData<T> =
  | { status: "loading"; data?: undefined; error?: undefined }
  | { status: "ready"; data: T; error?: undefined }
  | { status: "error"; data?: undefined; error: unknown };

/**
 * Hämtar data för en nyckel (t.ex. "workspace-id/kunskapsbas-id").
 *
 * - Data som hör till en ANNAN nyckel visas aldrig: byts workspace visas "loading"
 *   direkt i stället för föregående workspace data.
 * - Svar som kommer efter ett nyckelbyte eller unmount ignoreras (samma mönster som
 *   workspace-context.tsx).
 * - setData uppdaterar lokalt efter t.ex. uppladdning eller borttagning.
 */
export function useApiData<T>(key: string, load: () => Promise<T>) {
  const [state, setState] = useState<State<T>>({ key, status: "loading" });
  const [reloadCount, setReloadCount] = useState(0);
  const loadRef = useRef(load);

  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    let ignore = false;
    setState({ key, status: "loading" });

    loadRef.current().then(
      (data) => {
        if (!ignore) setState({ key, status: "ready", data });
      },
      (error: unknown) => {
        if (!ignore) setState({ key, status: "error", error });
      },
    );

    return () => {
      ignore = true;
    };
  }, [key, reloadCount]);

  const reload = useCallback(() => setReloadCount((n) => n + 1), []);

  const setData = useCallback(
    (update: (current: T) => T) =>
      setState((current) =>
        current.key === key && current.status === "ready"
          ? { ...current, data: update(current.data) }
          : current,
      ),
    [key],
  );

  const result: ApiData<T> =
    state.key !== key || state.status === "loading"
      ? { status: "loading" }
      : state.status === "ready"
        ? { status: "ready", data: state.data }
        : { status: "error", error: state.error };

  return { ...result, reload, setData };
}
