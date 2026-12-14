import type { Lang } from "../../../i18n";

/**
 * The short unit shown in a field or beside a value ("MINUTES from start of run" → "min"). The
 * full text stays in the option's description. Nothing for flags, counts and sentences.
 */
export function shortUnit(units: string | undefined, lang: Lang): string | undefined {
  const u = (units ?? "").trim().toLowerCase();
  if (!u) return undefined;
  const fr = lang === "fr";
  if (/^s-1$/.test(u)) return "s⁻¹";
  if (/^m\^-1$/.test(u)) return "m⁻¹";
  if (/^(?:m\/s|meters per second)$/.test(u)) return "m/s";
  if (/^(?:minutes?|min)\b/.test(u)) return "min";
  if (/^(?:seconds?|sec|s)\b/.test(u)) return "s";
  if (/^(?:hours?|hrs?)\b/.test(u)) return "h";
  if (/^days?\b/.test(u)) return fr ? "j" : "d";
  if (/^months?\b/.test(u)) return fr ? "mois" : "mo";
  if (/^years?\b/.test(u)) return fr ? "an" : "yr";
  if (/^(?:m|meters?|m agl)$/.test(u)) return "m";
  if (u === "km") return "km";
  if (u === "k") return "K";
  if (u === "c") return "°C";
  if (u === "pa") return "Pa";
  if (u === "mb") return "hPa";
  if (/^(?:deg|degrees?)$/.test(u)) return "°";
  if (u === "%") return "%";
  if (u === "dbz") return "dBZ";
  if (u === "g/kg") return "g/kg";
  if (/^(?:kg\/kg|kg kg\{-1\})$/.test(u)) return "kg/kg";
  return undefined;
}
