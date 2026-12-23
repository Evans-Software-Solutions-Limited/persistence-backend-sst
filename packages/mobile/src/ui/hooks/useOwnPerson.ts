import { useAdapters } from "./useAdapters";

/** This account's own name and photo, as last cached. Never "Me" as initials. */
export function useOwnPerson(userId: string | null): {
  name: string;
  avatarUrl: string | null;
} {
  const { storage } = useAdapters();
  const profile = userId
    ? storage.getCachedProfilePage(userId)?.payload.profile
    : undefined;
  return {
    name: profile?.fullName?.trim() || profile?.username?.trim() || "You",
    avatarUrl: profile?.avatarUrl ?? null,
  };
}
