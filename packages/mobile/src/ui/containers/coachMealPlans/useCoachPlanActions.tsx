import { t as translate, translator } from "@persistence/i18n";
import { useState, type ReactNode } from "react";

import type { NutritionPlan } from "@/domain/models/nutritionPlans";
import {
  resolvePlanId,
  visibleMyPlans,
} from "@/domain/services/nutritionPlans.service";
import { useGetTrainerClients } from "@/ui/hooks/useGetTrainerClients";
import type { NutritionPlansState } from "@/ui/hooks/useNutritionPlans";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import {
  ActionsSheetPresenter,
  ConfirmSheetPresenter,
  type SheetAction,
} from "@/ui/presenters/coachMealPlans/CoachPlanSheets";
import { CoachPlanSendContainer } from "./CoachPlanSendContainer";
import { useT } from "@/ui/hooks/useT";

/** The ⋯ menu's (and the plan page's primary) assign action, in English. */
export const ASSIGN_LABEL = translator("en")("coach:plans.assign");

const isLocal = (id: string) => id.startsWith("local-");

/**
 * The library plan actions (Brad, 15 Dec 2026: "the long press is not
 * obvious"): one menu for the row's ⋯ button, its long press and the plan
 * page's ⋯ — Assign to a client, Edit plan, Add to my plans (a copy in the
 * coach's own Fuel plans, offline too) and Delete (confirmed, queued) —
 * plus Assign on its own for the plan page's primary button. Assigning
 * needs a connection and a plan that has synced.
 *
 * Returns the openers and the sheets to render once.
 */
export function useCoachPlanActions(opts: {
  plans: NutritionPlansState;
  onEdit: (planId: string) => void;
  onToast: (message: string) => void;
  /** After Delete is confirmed (the plan page leaves). */
  onDeleted?: (planId: string) => void;
}): {
  openMenu: (planId: string) => void;
  openAssign: (planId: string) => void;
  canAssign: (planId: string) => boolean;
  sheets: ReactNode;
} {
  const t = useT();
  const { plans } = opts;
  const online = useOnlineStatus();
  const clients = useGetTrainerClients();
  const [menuId, setMenuId] = useState<string | null>(null);
  const [sendId, setSendId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const mine = visibleMyPlans(plans.cache);
  const byId = (id: string | null): NutritionPlan | null =>
    id
      ? (mine.find((p) => p.id === resolvePlanId(plans.cache, id)) ?? null)
      : null;
  const menuPlan = byId(menuId);
  const sendPlan = byId(sendId);
  const deletePlan = byId(deleteId);
  const canAssign = (id: string) => {
    const p = byId(id);
    return online && !!p && !isLocal(p.id);
  };

  const actions: SheetAction[] = menuPlan
    ? [
        {
          key: "send",
          title: t("coach:plans.assign"),
          subtitle: !online
            ? t("coach:plans.needsConnection")
            : isLocal(menuPlan.id)
              ? t("coach:plans.waiting")
              : t("coach:plans.withNote"),
          disabled: !canAssign(menuPlan.id),
        },
        {
          key: "edit",
          title: t("coach:plans.editPlan"),
          subtitle: t("coach:plans.editPlanHint"),
        },
        {
          key: "me",
          title: t("coach:plans.addToMine"),
          subtitle: t("coach:plans.addToMineHint"),
        },
        { key: "delete", title: t("delete"), danger: true },
      ]
    : [];

  const sheets = (
    <>
      <ActionsSheetPresenter
        visible={!!menuPlan}
        title={menuPlan?.name ?? ""}
        actions={actions}
        onAction={(key) => {
          const plan = menuPlan;
          setMenuId(null);
          if (!plan) return;
          if (key === "send") setSendId(plan.id);
          else if (key === "edit") opts.onEdit(plan.id);
          else if (key === "me") {
            // "Me": the coach's own copy. Plans made for clients stay out of
            // the coach's own Fuel plans (staging, Dec 2026); a copy goes in.
            void plans.duplicate(plan).then((copy) => {
              if (copy) opts.onToast(translate("coach:plans.addedToMine"));
            });
          } else setDeleteId(plan.id);
        }}
        onClose={() => setMenuId(null)}
      />
      <ConfirmSheetPresenter
        visible={!!deletePlan}
        title={
          deletePlan
            ? t("coach:plans.deleteTitle", { name: deletePlan.name })
            : ""
        }
        body={t("coach:plans.deleteBody")}
        confirmLabel={t("delete")}
        busy={false}
        onConfirm={() => {
          const id = deletePlan?.id ?? null;
          setDeleteId(null);
          if (!id) return;
          void plans.remove(id);
          opts.onDeleted?.(id);
        }}
        onClose={() => setDeleteId(null)}
      />
      {sendPlan ? (
        <CoachPlanSendContainer
          mode="send"
          plan={sendPlan}
          client={null}
          clients={clients.data ?? []}
          onDone={(text) => {
            opts.onToast(text(translate));
            // The send changed this plan's "With N clients".
            void plans.refresh();
          }}
          onClose={() => setSendId(null)}
        />
      ) : null}
    </>
  );

  return {
    openMenu: setMenuId,
    openAssign: (id) => {
      if (canAssign(id)) setSendId(id);
    },
    canAssign,
    sheets,
  };
}
