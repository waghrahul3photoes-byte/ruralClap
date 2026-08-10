import { useEffect, useState } from "react";
import { api } from "./api";

/** Loads the city locality list (/meta) once for area pickers. */
export function useLocalities(): string[] {
  const [localities, setLocalities] = useState<string[]>([]);
  useEffect(() => {
    api<{ localities: string[] }>("/meta")
      .then((m) => setLocalities(m.localities))
      .catch((e) => console.error("Failed to load localities:", e));
  }, []);
  return localities;
}
