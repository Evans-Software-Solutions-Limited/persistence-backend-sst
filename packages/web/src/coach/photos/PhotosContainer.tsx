import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useT } from "@/lib/useT";
import { isCoachApiError } from "../api/coachApi";
import type { RosterClient } from "../api/types";
import { COACH_NETWORK_MODE, useOnline } from "../hooks/coachQueries";
import { clockTime, firstName } from "../lib/people";
import { LoadError, Loading } from "../ui/parts";
import { PHOTOS_REFRESH_MS, photosKey, usePhotosApi } from "./api";
import { denialOf, newestFirst, orderedPair } from "./lib";
import { PhotosState, PhotosTab } from "./PhotosTab";
import type { ClientPhotos, PhotoPose, PhotosDenial } from "./types";

/** What the query keeps when the server refuses: why it refused. */
type PhotosAnswer = ClientPhotos | { denied: PhotosDenial };

const deniedIn = (a: PhotosAnswer | undefined): PhotosDenial | null =>
  a && "denied" in a ? a.denied : null;

const photosIn = (a: PhotosAnswer | undefined): ClientPhotos | undefined =>
  a && !("denied" in a) ? a : undefined;

/**
 * Client → Photos (C3.4a, PER-138). Reads the coach gallery; every open and
 * every 4 minutes it reads again, so view links (5 minutes) are fresh.
 * Images are cached by photo id (`usePhotoSrc`). The server decides access:
 * a refusal (switch off, not shared, coaching ended) replaces anything shown.
 */
export function PhotosContainer({ client }: { client: RosterClient }) {
  const t = useT();
  const api = usePhotosApi();
  const online = useOnline();
  const clientFirst = firstName(client.name);
  const q = useQuery({
    queryKey: photosKey(client.id),
    // PER-160: a refusal is the server's answer, so it becomes the query's
    // data: it shows at once (no retries), replaces photos loaded before, and
    // survives later failures that aren't refusals (React Query keeps `data`
    // when a refetch fails). Only a later success replaces it.
    queryFn: (): Promise<PhotosAnswer> =>
      api.clientPhotos(client.id).catch((e: unknown) => {
        const denied = denialOf(e);
        if (denied) return { denied };
        throw e;
      }),
    networkMode: COACH_NETWORK_MODE,
    staleTime: 0,
    refetchOnMount: "always",
    refetchInterval: PHOTOS_REFRESH_MS,
    // Other failures are retried 3 times before showing.
    retry: 3,
  });
  const [pose, setPose] = useState<PhotoPose>("front");
  // The compared pair as [picked before, picked last] (shown oldest first).
  const [picked, setPicked] = useState<[string, string] | null>(null);

  const denial = deniedIn(q.data);
  const photos = photosIn(q.data);
  const sets = useMemo(() => newestFirst(photos?.sets ?? []), [photos]);
  const settingsHref = `/coach/clients/${client.id}/settings`;

  if (denial) {
    return (
      <PhotosState
        kind={denial}
        clientFirst={clientFirst}
        settingsHref={settingsHref}
      />
    );
  }
  if (q.isPending) return <Loading />;
  if (!photos) {
    const offline = !online || (isCoachApiError(q.error) && q.error.offline);
    return (
      <LoadError
        message={
          offline
            ? t("webCoach:photos.offline", { name: clientFirst })
            : t("webCoach:photos.loadFailed", { name: clientFirst })
        }
        onRetry={() => void q.refetch()}
      />
    );
  }
  if (sets.length === 0) {
    return (
      <PhotosState
        kind="empty"
        clientFirst={clientFirst}
        settingsHref={settingsHref}
      />
    );
  }

  const pair = orderedPair(sets, picked);
  const offline = !online || (isCoachApiError(q.error) && q.error.offline);
  // PER-206: pose tabs only (C3.4a), so any two dates come from the sets. A
  // set already compared changes nothing; another set replaces the one picked
  // before the last, so the last pick stays (at first, the latest).
  const pickSet = (id: string) => {
    if (!pair || pair.some((s) => s.id === id)) return;
    const last =
      picked && pair.some((s) => s.id === picked[1]) ? picked[1] : pair[1].id;
    setPicked([last, id]);
  };

  return (
    <PhotosTab
      clientFirst={clientFirst}
      sets={sets}
      pair={pair}
      pose={pose}
      offlineAsOf={offline ? clockTime(q.dataUpdatedAt) : null}
      onPose={setPose}
      onPickSet={pickSet}
    />
  );
}
