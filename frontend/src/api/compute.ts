/**
 * Compute profiles (where the WRF/WPS engine of this computer is), for the Compute page.
 *
 * Verification runs commands on the engine: it is a mutation, started only by a click.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { post, put } from "./client";
import { keys } from "./system";
import type { ComputeProfile, ProfilesResponse, VerifyResponse } from "./types";

const computeApi = {
  save: (profile: ComputeProfile) => put<ProfilesResponse>(`/api/profiles/${encodeURIComponent(profile.id)}`, profile),
  verify: (profile: ComputeProfile) => post<VerifyResponse>("/api/profiles/verify", profile),
};

function useProfilesChanged() {
  const client = useQueryClient();
  return (data: ProfilesResponse) => {
    client.setQueryData(keys.profiles, data);
    // The default profile and the engine readiness can change with the list
    void client.invalidateQueries({ queryKey: keys.settings });
    void client.invalidateQueries({ queryKey: keys.health });
    // The cleanup reads the data folder of the default engine
    void client.invalidateQueries({ queryKey: keys.storage });
  };
}

export function useSaveProfile() {
  const changed = useProfilesChanged();
  return useMutation({ mutationFn: computeApi.save, onSuccess: changed });
}

/** Connects to the engine and runs the read-only installation check (up to a few minutes). */
export function useVerifyProfile() {
  return useMutation({ mutationFn: computeApi.verify });
}
