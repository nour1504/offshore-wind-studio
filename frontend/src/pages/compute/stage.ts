/** The cause of an installation stopped by an error, from the end of its log, in a word. */
export function installFailure(text: string) {
  const has = (pattern: RegExp) => pattern.test(text);
  if (has(/The engine is running \(/)) return "running";
  if (has(/does not apply to the WRF sources/)) return "sources";
  if (has(/No space left|Not enough free space|Disk quota/i)) return "space";
  if (has(/Another installation is working/)) return "busy";
  if (has(/already exists and is not a geography/)) return "taken";
  if (has(/ucar\.edu.*403|403.*ucar|returned error: 403/i)) return "blocked";
  if (has(/checksum|corrupted|Incomplete download|unexpected end of file|gzip: .*(invalid|corrupt)/i))
    return "corrupted";
  if (
    has(
      /Could not resolve host|Failed to connect|Connection (timed out|reset|refused)|Operation timed out|curl: \(\d+\)/i,
    )
  )
    return "network";
  if (has(/Killed|Cannot allocate memory|out of memory|signal 9/i)) return "memory";
  if (has(/Not available on the target|Managed tool missing|No C preprocessor|NetCDF C and Fortran/)) return "tools";
  if (has(/build failed|not configured for dmpar|dmpar option not found|Could not set the C preprocessor/))
    return "build";
  return "other";
}

/** The nine steps of an installation, as the Compute page names them, in the installer's order. */
export const INSTALL_STEPS = [
  "space",
  "libraries",
  "sources",
  "geography",
  "tests",
  "patch",
  "wrf",
  "wps",
  "verify",
] as const;
type InstallStep = (typeof INSTALL_STEPS)[number];

// The installer's stages in each step ("complement-lake_depth" is a complement)
const STAGE_STEP: Record<string, InstallStep> = {
  queued: "space",
  transfer: "space",
  start: "space",
  "space-check": "space",
  "package-manager": "libraries",
  libraries: "libraries",
  "site-libraries": "libraries",
  sources: "sources",
  "geography-download": "geography",
  "geography-unpack": "geography",
  complement: "geography",
  fetched: "tests",
  "compiler-check": "tests",
  "patch-wrf": "patch",
  "compile-wrf": "wrf",
  "compile-wps": "wps",
  verify: "verify",
  verified: "verify",
};
// The share of each step in the whole, from what it usually takes: a ring that only goes forward
// (the installer's own figure goes back when the compilation follows the downloads)
const WEIGHT: Record<InstallStep, number> = {
  space: 1,
  libraries: 9,
  sources: 6,
  geography: 24,
  tests: 2,
  patch: 1,
  wrf: 40,
  wps: 12,
  verify: 5,
};

/**
 * Where an installation stands: the step under way (its index), how much of it is done when the
 * installer measures it (the downloads and unpacking of the geography), and the whole in percent.
 */
export function installSteps(
  stage: string,
  progress: number,
  finished = false,
): { at: number; share: number | null; percent: number } {
  if (finished) return { at: INSTALL_STEPS.length, share: null, percent: 100 };
  const step = STAGE_STEP[stage.startsWith("complement-") ? "complement" : stage] ?? "space";
  const at = INSTALL_STEPS.indexOf(step);
  // The geography moves from 40 % to 66 % of the installer's figure while it downloads and unpacks
  const share =
    step === "geography" ? Math.max(0, Math.min(1, (progress - 0.4) / 0.26)) : stage === "verified" ? 1 : null;
  const before = INSTALL_STEPS.slice(0, at).reduce((sum, key) => sum + WEIGHT[key], 0);
  return { at, share, percent: Math.min(99, Math.round(before + (share ?? 0) * WEIGHT[step])) };
}
