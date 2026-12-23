import type { ProfilePageProfile } from "@/domain/models/profilePage";
import { useAdapters } from "./useAdapters";

/** This account's own name and photo. `name` is "" when it has neither name nor username. */
export interface OwnPerson {
  name: string;
  avatarUrl: string | null;
}

export function ownPerson(
  profile:
    | Pick<ProfilePageProfile, "fullName" | "username" | "avatarUrl">
    | undefined,
): OwnPerson {
  return {
    name: profile?.fullName?.trim() || profile?.username?.trim() || "",
    avatarUrl: profile?.avatarUrl ?? null,
  };
}

/** `ownPerson` from the cached profile, so it's there offline (PER-256). */
export function useOwnPerson(userId: string | null): OwnPerson {
  const { storage } = useAdapters();
  return ownPerson(
    userId ? storage.getCachedProfilePage(userId)?.payload.profile : undefined,
  );
}
