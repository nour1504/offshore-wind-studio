/**
 * Compute profiles on the client: blank profiles per kind, identifiers, the shape sent to the
 * server, and what tells the engine the application installed (owstudio.core.engine.profiles).
 */
import type { ComputeProfile, ProfileKind } from "../../api/types";

const MANAGED_DISTRO = "OffshoreWindStudio-WRF";
const MANAGED_USER = "owstudio";

/** What an installation takes, in GB, as the server counts it (NEED_* in install.py): WRF and WPS,
 * the libraries, each geography; WRF and WPS compiled again where they are. */
export const ENGINE_GB = {
  programs: 6,
  libraries: 3,
  "mandatory-high": 33,
  "mandatory-low": 1,
  existing: 0,
  again: 2,
} as const;

/** The profiles shown: the managed WSL distribution, or this Linux computer. */
export function localProfile(profile: Pick<ComputeProfile, "kind" | "wsl_distro">): boolean {
  return profile.kind === "local" || (profile.kind === "wsl" && profile.wsl_distro === MANAGED_DISTRO);
}

/** The installer's dedicated absolute Linux root, also checked on the backend before use. */
export function validInstallRoot(value: string): boolean {
  const root = value.trim().replace(/\/+$/, "") || "/";
  return (
    /^\/[A-Za-z0-9_./-]+$/.test(root) &&
    !["/", "/usr", "/usr/local", "/opt", "/home", "/tmp", "/var", "/root", "/etc"].includes(root) &&
    !root.split("/").includes("..")
  );
}

/** Lower-case identifier from a name: "WSL Ubuntu 22.04" -> "wsl-ubuntu-22-04". */
function slug(text: string): string {
  return (
    text
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40)
      .replace(/-$/, "") || "profile"
  );
}

/** ``base``, or ``base-2``, ``base-3``… when already taken. */
function uniqueId(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const root = slug(base);
  if (!used.has(root)) return root;
  for (let i = 2; ; i += 1) {
    const suffix = `-${i}`;
    const candidate = `${root.slice(0, 40 - suffix.length).replace(/-$/, "")}${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
}

/** A new profile of this kind with the server's defaults. */
export function blankProfile(kind: ProfileKind, name: string, taken: Iterable<string>): ComputeProfile {
  return withKind(
    {
      id: uniqueId(name, taken),
      name,
      kind,
      install: { wrf_dir: "", wps_dir: "", geog_dir: "", env_setup: "", work_dir: "", input_dir: "" },
      resources: { mpi_command: "mpirun -np {ranks}" },
      wsl_distro: kind === "wsl" ? MANAGED_DISTRO : "",
      wsl_user: kind === "wsl" ? MANAGED_USER : "",
      notes: "",
      engine_manifest: {},
    },
    kind,
  );
}

/** The profile with the settings blocks its kind needs (existing values are kept). */
function withKind(profile: ComputeProfile, kind: ProfileKind): ComputeProfile {
  return {
    ...profile,
    kind,
    wsl_distro: kind === "wsl" ? MANAGED_DISTRO : profile.wsl_distro,
    wsl_user: kind === "wsl" ? MANAGED_USER : profile.wsl_user,
  };
}

/** The profile as the server stores it: text trimmed, WSL fields only for WSL. */
export function normalize(profile: ComputeProfile): ComputeProfile {
  const kind = profile.kind;
  const install = profile.install;
  return {
    // The profile list also carries `missing` and `default`. They are response metadata,
    // not ComputeProfile fields: the server's strict request model rejects either one.
    id: profile.id,
    kind,
    name: profile.name.trim(),
    install: {
      wrf_dir: install.wrf_dir.trim(),
      wps_dir: install.wps_dir.trim(),
      geog_dir: install.geog_dir.trim(),
      work_dir: "",
      input_dir: install.input_dir.trim(),
      env_setup: install.env_setup.replace(/\s+$/, ""),
    },
    resources: { mpi_command: profile.resources.mpi_command.trim() },
    wsl_distro: kind === "wsl" ? profile.wsl_distro.trim() : "",
    wsl_user: kind === "wsl" ? (profile.wsl_user ?? "").trim() : "",
    notes: profile.notes.trim(),
    // The provenance stays only while the profile still points at the engine it describes
    engine_manifest: describedEngine(profile) ? (profile.engine_manifest ?? {}) : {},
  };
}

/** The profile points at the engine the application installed (its folders are unchanged). */
function describedEngine(profile: ComputeProfile): boolean {
  const root = profile.engine_manifest?.root;
  if (!root) return false;
  const install = profile.install;
  return (
    install.wrf_dir.trim() === `${root}/WRF` &&
    install.wps_dir.trim() === `${root}/WPS` &&
    install.geog_dir.trim() === (profile.engine_manifest.geography?.path ?? "")
  );
}

/** The profile uses the engine the application installed, and that engine is on its machine. */
export function installedEngine(profile: ComputeProfile): boolean {
  return describedEngine(profile) && profile.engine_manifest.state !== "removed";
}

/** The engine the application installed for this profile was removed: it can be installed again as it was. */
export function removedEngine(profile: ComputeProfile): boolean {
  return describedEngine(profile) && profile.engine_manifest.state === "removed";
}

/** An engine installed before 0.6.2 keeps its data inside it (<engine>/input): where they go now. */
export function oldDataFolder(profile: ComputeProfile): string | null {
  const root = profile.engine_manifest?.root;
  if (!root?.startsWith("/")) return null;
  const folder = profile.install.input_dir.trim().replace(/\/+$/, "");
  if (folder && folder !== `${root}/input` && folder !== `${root}/work`) return null;
  return `${root.slice(0, root.lastIndexOf("/"))}/donnees`;
}
