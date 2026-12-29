import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";

import type { FoundSummary } from "../ui/FoundTree";
import { caseKeys } from "./cases";
import { FRESH, get, patch, post, put } from "./client";
import { dataApi, fileListingKeys } from "./data";
import { resultKeys, runKeys } from "./results";
import type {
  ComputeProfile,
  Folders,
  Health,
  Job,
  ProfilesResponse,
  Settings,
  StorageUsage,
  VerifyResponse,
} from "./types";

export const systemApi = {
  health: () => get<Health>("/api/health"),
  settings: () => get<Settings>("/api/settings"),
  patchSettings: (changes: Partial<Pick<Settings, "language" | "default_profile">>) =>
    patch<Settings>("/api/settings", changes),
  setCdsKey: (key: string) => put<void>("/api/settings/cds-key", { key }),
  profiles: () => get<ProfilesResponse>("/api/profiles"),
  saveProfile: (profile: ComputeProfile) =>
    put<ProfilesResponse>(`/api/profiles/${encodeURIComponent(profile.id)}`, profile),
  verifyProfile: (profile: ComputeProfile) => post<VerifyResponse>("/api/profiles/verify", profile),
  storage: () => get<StorageUsage>("/api/storage"),
  setDataRoot: (path: string, move: boolean) => put<StorageUsage>("/api/storage/data-root", { path, move }),
  setFolders: (folders: Folders) => put<StorageUsage>("/api/storage/folders", folders),
  cleanup: (body: { runs?: string[]; intermediates?: string[]; inputs?: string[] }) =>
    post<StorageUsage & { done: string[] }>("/api/storage/cleanup", body),
  job: <R>(id: string) => get<Job<R>>(`/api/jobs/${id}`),
  cancelJob: (id: string) => post<{ cancelled: boolean }>(`/api/jobs/${id}/cancel`),
};

export const keys = {
  health: ["health"] as const,
  settings: ["settings"] as const,
  profiles: ["profiles"] as const,
  storage: ["storage"] as const,
  job: (id: string) => ["job", id] as const,
};

export function useHealth() {
  return useQuery({ queryKey: keys.health, queryFn: systemApi.health, refetchInterval: 30_000 });
}

export function useSettings() {
  return useQuery({ queryKey: keys.settings, queryFn: systemApi.settings, staleTime: 60_000 });
}

export function usePatchSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: systemApi.patchSettings,
    onSuccess: (settings) => client.setQueryData(keys.settings, settings),
  });
}

export function useProfiles() {
  return useQuery({ queryKey: keys.profiles, queryFn: systemApi.profiles, staleTime: FRESH });
}

export function useSaveProfile() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: systemApi.saveProfile,
    onSuccess: (data) => {
      client.setQueryData(keys.profiles, data);
      // The default profile, the readiness of the engine and the data folder that the cleanup reads can change with it
      for (const key of [keys.settings, keys.health, keys.storage]) void client.invalidateQueries({ queryKey: key });
    },
  });
}

/** Connects to the engine and runs the read-only installation check (up to a few minutes). */
export function useVerifyProfile() {
  return useMutation({ mutationFn: systemApi.verifyProfile });
}

export function useStorage() {
  return useQuery({ queryKey: keys.storage, queryFn: systemApi.storage });
}

/** Follows a background job until it ends. */
export function useJob<R>(id: string | null) {
  return useQuery({
    queryKey: keys.job(id ?? ""),
    queryFn: () => systemApi.job<R>(id!),
    enabled: Boolean(id),
    refetchInterval: (query) => (query.state.data && query.state.data.state !== "running" ? false : 1000),
  });
}

/* ------------------------------------------------------------------ changes made from the settings */
export type InputFolder = "gfs" | "era5" | "sst";
const INPUT_FOLDERS: InputFolder[] = ["gfs", "era5", "sst"];

interface CleanupRequest {
  /** Runs deleted entirely, as "case/run" */
  runs: string[];
  /** Runs whose prepared files are deleted, results and logs kept */
  intermediates: string[];
  /** Download folders emptied */
  inputs: InputFolder[];
}

const INPUT_SIZES = "settings-input-sizes";

/** Moves (or only switches) the data folder; every project and run then comes from the new place. */
export function useSetDataRoot() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ path, move }: { path: string; move: boolean }) => systemApi.setDataRoot(path, move),
    onSuccess: (storage) => {
      client.setQueryData(keys.storage, storage);
      void client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== keys.storage[0] });
    },
    // A move that stops half-way may have moved some folders already
    onError: () => void client.invalidateQueries({ queryKey: keys.storage }),
  });
}

export function useSetFolders() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (folders: Folders) => systemApi.setFolders(folders),
    onSuccess: (storage) => {
      client.setQueryData(keys.storage, storage);
      void client.invalidateQueries({ queryKey: keys.settings });
      void client.invalidateQueries({ queryKey: [INPUT_SIZES] });
      void client.invalidateQueries({ queryKey: fileListingKeys.every });
    },
  });
}

export function useCleanup() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: CleanupRequest) => systemApi.cleanup(body),
    onSuccess: ({ done: _done, ...storage }) => {
      client.setQueryData<StorageUsage>(keys.storage, storage);
    },
    onSettled: (_data, error) => {
      // Even a refused or interrupted cleanup may have deleted the first items
      if (error) void client.invalidateQueries({ queryKey: keys.storage });
      // Run lists, project cards and results show the deleted runs
      for (const key of [caseKeys.list, caseKeys.every, runKeys.every, resultKeys.every, [INPUT_SIZES]]) {
        void client.invalidateQueries({ queryKey: key });
      }
    },
  });
}

export function useSetCdsKey() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (key: string) => systemApi.setCdsKey(key.trim()),
    onSuccess: () => void client.invalidateQueries({ queryKey: keys.settings }),
  });
}

export interface InputFolderSize {
  source: InputFolder;
  path: string;
  /** null while loading or when the folder could not be read */
  bytes: number | null;
  files: number | null;
  /** The folders the files are in, by year for the downloads */
  tree: FoundSummary | null;
  loading: boolean;
  error: string | null;
}

/** Size of the download folders (gfs, era5, sst) with their subfolders; a missing folder is empty. */
export function useInputFolderSizes(inputRoot: string | undefined): InputFolderSize[] {
  const results = useQueries({
    queries: INPUT_FOLDERS.map((source) => {
      const path = inputRoot ? joinPath(inputRoot, source) : "";
      return {
        queryKey: [INPUT_SIZES, path],
        enabled: Boolean(inputRoot),
        retry: false,
        staleTime: 30_000,
        queryFn: async () => {
          // A source never downloaded has no folder yet: an empty listing
          const listing = await dataApi.files(path, "*", true);
          return { bytes: listing.total_bytes, files: listing.count, tree: listing.tree };
        },
      };
    }),
  });
  return INPUT_FOLDERS.map((source, i) => {
    const query = results[i];
    return {
      source,
      path: inputRoot ? joinPath(inputRoot, source) : "",
      bytes: query.data?.bytes ?? null,
      files: query.data?.files ?? null,
      tree: query.data?.tree ?? null,
      loading: query.isLoading,
      error: query.error?.message ?? null,
    };
  });
}

/* ----------------------------------------------------------------------------------------- paths */
/** "C:\Data" + "input" with the separator of the path. */
export function joinPath(root: string, ...names: string[]): string {
  const sep = root.includes("\\") ? "\\" : "/";
  return [root.replace(/[\\/]+$/, ""), ...names].join(sep);
}

const normalise = (p: string) => p.trim().replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

/** Comparable form of a path: same separators, no trailing separator, case ignored (Windows). */
export function samePath(a: string, b: string): boolean {
  return normalise(a) === normalise(b);
}

/** True when `inner` is below `outer` (not equal). */
export function isInside(inner: string, outer: string): boolean {
  return normalise(inner).startsWith(`${normalise(outer)}/`);
}

/** The server needs a full path: a drive (D:\), a network share (\\server), a Unix path or ~. */
export function isAbsolutePath(path: string): boolean {
  const p = path.trim();
  return /^[a-zA-Z]:[\\/]/.test(p) || p.startsWith("\\\\") || p.startsWith("/") || p.startsWith("~");
}
