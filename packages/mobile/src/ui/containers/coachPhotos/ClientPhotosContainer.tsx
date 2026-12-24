import { useCallback, useRef } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { useCoachClientPhotos } from "@/ui/hooks/useCoachClientPhotos";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { ClientPhotosTabPresenter } from "@/ui/presenters/coachPhotos/ClientPhotosTabPresenter";
import {
  firstNameOf,
  photosState,
  poseKey,
  setRowView,
  showingOffline,
} from "./coachPhotoViews";
import { useLanguage } from "@/ui/hooks/useT";

/**
 * C3.4b Photos tab on the client page (PER-138): the latest set, then the
 * earlier ones; Compare, a latest photo or an earlier set opens C3.4c.
 * Coming back to the page (e.g. from compare) re-reads the saved list and the
 * server, so a refusal compare got is shown here too.
 */
export function ClientPhotosContainer(p: {
  clientId: string;
  clientName: string | null;
  /** Bumped by the page's pull-to-refresh. */
  refreshKey?: number;
}) {
  useLanguage(); // The services below give text in it.
  const router = useRouter();
  const online = useOnlineStatus();
  const photos = useCoachClientPhotos(p.clientId, {
    refreshKey: p.refreshKey,
  });
  const { reload, refresh } = photos;
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      // The mount already reads; only a return to the page reads again.
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      reload();
      void refresh();
    }, [reload, refresh]),
  );
  const state = photosState(photos, online);
  const [latest, ...earlier] = photos.sets;

  const openCompare = (params: { pose?: string; setId?: string }) =>
    router.push({
      pathname: "/(app)/clients/[id]/photos-compare",
      params: {
        id: p.clientId,
        ...(p.clientName ? { name: p.clientName } : {}),
        ...params,
      },
    } as never);

  return (
    <ClientPhotosTabPresenter
      state={state}
      clientFirst={firstNameOf(p.clientName)}
      latest={latest ? setRowView(latest) : null}
      rows={earlier.map(setRowView)}
      offline={showingOffline(photos, online)}
      onCompare={() => openCompare({})}
      onOpenLatest={(pose) => openCompare({ pose: poseKey(pose) })}
      onOpenSet={(setId) => openCompare({ setId })}
      onRetry={() => void photos.refresh()}
    />
  );
}
