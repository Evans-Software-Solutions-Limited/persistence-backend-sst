import { useEffect, useMemo, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";

import {
  findPastResponse,
  pastResponseView,
} from "@/domain/services/athleteFormHistory.service";
import { trainPlanRoute } from "@/ui/navigation/trainPlan";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAthleteFormHistory } from "@/ui/hooks/useAthleteFormHistory";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useLanguage } from "@/ui/hooks/useT";
import {
  PastFormResponsePresenter,
  type PastPhoto,
} from "@/ui/presenters/athleteForms/PastFormResponsePresenter";

/**
 * `/forms/past/[id]` — PER-154: a past response, from the cached history so
 * it opens offline. Photos need a short-lived view link
 * (`GET /users/me/media/:id`), fetched when online; the image is cached by
 * its media id, so one seen before still shows offline.
 */
export function PastFormResponseContainer() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useAdapters();
  const online = useOnlineStatus();
  const history = useAthleteFormHistory();
  const item = findPastResponse(history.data, id ?? "");
  const language = useLanguage();
  const view = useMemo(() => {
    void language; // The answers' dates and labels are written in it.
    return item ? pastResponseView(item) : null;
  }, [item, language]);

  const mediaIds = useMemo(
    () =>
      (view?.answers ?? [])
        .map((a) => a.photoMediaId)
        .filter((m): m is string => m !== null),
    [view],
  );
  const mediaKey = mediaIds.join(",");
  const [photos, setPhotos] = useState<Record<string, PastPhoto | "failed">>(
    {},
  );
  useEffect(() => {
    if (!online || mediaKey === "") return;
    let live = true;
    for (const mediaId of mediaKey.split(",")) {
      void api.getMyMediaView(mediaId).then((res) => {
        if (!live) return;
        setPhotos((prev) => ({
          ...prev,
          [mediaId]: res.ok
            ? { uri: res.value.url, cacheKey: `form-answer-${mediaId}` }
            : "failed",
        }));
      });
    }
    return () => {
      live = false;
    };
  }, [api, online, mediaKey]);

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace(trainPlanRoute() as never);
  };

  return (
    <PastFormResponsePresenter
      state={
        view
          ? "ready"
          : history.data === null && history.error === null
            ? "loading"
            : "missing"
      }
      view={view}
      photos={photos}
      online={online}
      onClose={close}
    />
  );
}
