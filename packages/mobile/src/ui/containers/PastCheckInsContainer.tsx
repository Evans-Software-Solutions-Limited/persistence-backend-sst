import { useMemo } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";

import { pastCheckIns } from "@/domain/services/athleteForms.service";
import { trainPlanRoute } from "@/ui/navigation/trainPlan";
import { useAthleteFormHistory } from "@/ui/hooks/useAthleteFormHistory";
import { useLanguage } from "@/ui/hooks/useT";
import { PastCheckInsPresenter } from "@/ui/presenters/athleteForms/PastCheckInsPresenter";

/**
 * `/forms/past?coachId=` (PER-247): one coach's answered check-ins from before
 * this week, from the cached history, so it opens offline. Each opens the past
 * response, where the coach's reply is.
 */
export function PastCheckInsContainer() {
  const router = useRouter();
  const { coachId } = useLocalSearchParams<{ coachId: string }>();
  const history = useAthleteFormHistory();
  const language = useLanguage();
  const rows = useMemo(() => {
    void language; // The rows' dates are written in it.
    return pastCheckIns(history.data, coachId ?? "");
  }, [history.data, coachId, language]);

  return (
    <PastCheckInsPresenter
      rows={rows}
      isLoading={history.data === null && history.error === null}
      onOpen={(requestId) =>
        router.push({
          pathname: "/(app)/forms/past/[id]",
          params: { id: requestId },
        } as never)
      }
      onClose={() => {
        if (router.canGoBack()) router.back();
        else router.replace(trainPlanRoute() as never);
      }}
    />
  );
}
