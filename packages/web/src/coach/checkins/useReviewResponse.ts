import { useQueryClient } from "@tanstack/react-query";
import type { FormResponse } from "../api/types";
import { coachKeys, useCoachApi } from "../hooks/coachQueries";
import { notificationKeys } from "../notifications/queries";

/**
 * Mark a check-in reviewed, with a reply or without (C3.3, C13i). The
 * answer goes into the client's history, and the review also clears its
 * Today item (and marks its event read).
 */
export function useReviewResponse(clientId: string) {
  const api = useCoachApi();
  const queryClient = useQueryClient();
  return async (responseId: string, replyText?: string) => {
    const updated = await api.reviewResponse(clientId, responseId, replyText);
    queryClient.setQueryData<{
      data: FormResponse[];
      nextCursor: string | null;
    }>(
      coachKeys.responses(clientId),
      (old) =>
        old && {
          ...old,
          data: old.data.map((r) => (r.id === updated.id ? updated : r)),
        },
    );
    void queryClient.invalidateQueries({ queryKey: notificationKeys.today });
    void queryClient.invalidateQueries({ queryKey: notificationKeys.feed });
  };
}
