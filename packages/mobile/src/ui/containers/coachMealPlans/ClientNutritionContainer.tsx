import { type Translate, translator } from "@persistence/i18n";
import { notSharedLine } from "@/domain/models/coachSharing";
import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";

import {
  asNutritionTarget,
  assignmentStatus,
  calorieLine,
  firstName,
  kcalText,
  loggedThisWeek,
  macroLine,
  mealCount,
  planDayNames,
  plannedLine,
  targetSetBy,
} from "@/domain/services/coachMealPlans.service";
import {
  resolvePlanId,
  visibleMyPlans,
} from "@/domain/services/nutritionPlans.service";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useCoachClientMealPlans } from "@/ui/hooks/useCoachClientMealPlans";
import { useGetRecipes } from "@/ui/hooks/useGetRecipes";
import { useNutritionPlans } from "@/ui/hooks/useNutritionPlans";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useCloseAfterSave } from "@/ui/hooks/useCloseAfterSave";
import { ClientNutritionTabPresenter } from "@/ui/presenters/coachMealPlans/ClientNutritionTabPresenter";
import {
  ActionsSheetPresenter,
  ConfirmSheetPresenter,
  PickerSheetPresenter,
} from "@/ui/presenters/coachMealPlans/CoachPlanSheets";
import { Note } from "@/ui/presenters/coachForms/kit";
import { PlanOpenedSheetPresenter } from "@/ui/presenters/coachMealPlans/PlanOpenedSheetPresenter";
import { CoachPlanSendContainer } from "./CoachPlanSendContainer";
import { CoachRecipeShareContainer } from "./CoachRecipeShareContainer";
import { useT } from "@/ui/hooks/useT";

/** The English, as the tests read it. */
export const WAITING_TO_SYNC = translator("en")("coach:plans.waiting");
export const SEND_WAITING = translator("en")("coach:plans.sendWaiting");
const isLocalPlanId = (id: string) => id.startsWith("local-");

const clock = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/**
 * C3.2b iPhone · Nutrition (PER-135): the client's own target, this coach's
 * plans for them with status and usage, calorie adherence (PER-114), and the
 * C1b actions: Edit plan, Change the note, Remove. `?send=<planId>` (a plan
 * just built for this client) opens Send. Sending, notes, removing and
 * recipe share need a connection; the last read stays on screen offline.
 */
export function ClientNutritionContainer(p: {
  clientId: string;
  clientName: string | null;
  /**
   * PER-193: Food and calories isn't shared with this coach (PER-212): the
   * calorie line says "Not shared" (the plans still show).
   */
  foodNotShared?: boolean;
}) {
  const t = useT();
  const { api } = useAdapters();
  const { session } = useAuth();
  const online = useOnlineStatus();
  const params = useLocalSearchParams<{ send?: string }>();
  const state = useCoachClientMealPlans(p.clientId);
  const library = useNutritionPlans();
  const recipes = useGetRecipes();
  const name = p.clientName ?? "";
  const first = firstName(name);
  const client = { id: p.clientId, name };

  const [openId, setOpenId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [noteId, setNoteId] = useState<string | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const startRemove = useCloseAfterSave(removeId !== null, () =>
    setRemoveId(null),
  );
  const [picking, setPicking] = useState(false);
  // Two kinds of Send: the route's `?send=` (a plan just built for this
  // client, maybe still waiting to sync) and one picked from + Add. They're
  // kept apart so finishing one never cancels the other.
  const [routeSendId, setRouteSendId] = useState<string | null>(null);
  const [pickedSendId, setPickedSendId] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [removeFailed, setRemoveFailed] = useState(false);
  const [toast, setToast] = useState<{ text: (t: Translate) => string } | null>(
    null,
  );

  // `?send=` stays in the route until that Send is finished with (sent,
  // closed or the waiting note dismissed): a remount (pull to refresh, the
  // header loader) picks a pending "waiting to sync" Send back up.
  useEffect(() => {
    if (typeof params.send === "string" && params.send) {
      setRouteSendId(params.send);
    }
  }, [params.send]);

  const assignments = state.data?.assignments ?? null;
  const find = (id: string | null) =>
    assignments?.find((a) => a.id === id) ?? null;
  const mine = visibleMyPlans(library.cache);
  // A plan built on this phone keeps its local id until its create syncs:
  // follow the alias to the server id, and wait while it's still local.
  const resolvedSend = routeSendId
    ? resolvePlanId(library.cache, routeSendId)
    : null;
  const routeWaiting = !!resolvedSend && isLocalPlanId(resolvedSend);
  const routePlan =
    resolvedSend && !routeWaiting
      ? (mine.find((x) => x.id === resolvedSend) ?? null)
      : null;
  const pickedPlan = pickedSendId
    ? (mine.find((x) => x.id === resolvePlanId(library.cache, pickedSendId)) ??
      null)
    : null;
  const target = state.data?.target ?? null;
  const opened = find(openId);
  const menu = find(menuId);
  const noteFor = find(noteId);
  const removeFor = find(removeId);

  /** The route's Send is finished with: forget it here and in the route. */
  function finishRouteSend() {
    setRouteSendId(null);
    if (typeof params.send === "string" && params.send) {
      router.setParams({ send: "" } as never);
    }
  }

  function showDone(text: (t: Translate) => string) {
    setToast({ text });
    void state.reload();
  }

  const editPlan = (planId: string) =>
    router.push(
      `/(app)/coach-meal-plans/edit?id=${encodeURIComponent(planId)}&client=${encodeURIComponent(p.clientId)}&clientName=${encodeURIComponent(name)}` as never,
    );

  const loadError =
    state.error && !state.data
      ? online
        ? t("coach:plans.loadFailed", { name: first })
        : t("coach:plans.loadOffline", { name: first })
      : null;

  return (
    <>
      <ClientNutritionTabPresenter
        clientFirst={first}
        target={
          target
            ? t("coach:plans.targetLine", {
                kcal: kcalText(target.dailyKcal),
                macros: macroLine(target),
              })
            : null
        }
        targetBy={
          target
            ? targetSetBy(
                target.setByUserId,
                session?.userId ?? null,
                p.clientId,
                first,
              )
            : null
        }
        rows={
          assignments
            ? assignments.map((a) => {
                const st = assignmentStatus(a, first);
                return {
                  assignmentId: a.id,
                  name: a.plan.name,
                  planned: plannedLine(a.plan),
                  status: st.text,
                  tone: st.tone,
                };
              })
            : state.isLoading
              ? null
              : []
        }
        loggedThisWeek={
          assignments && assignments.length > 0
            ? t("coach:plans.loggedThisWeek", {
                number: loggedThisWeek(assignments),
              })
            : null
        }
        calories={
          p.foodNotShared ? notSharedLine(first) : calorieLine(state.calories)
        }
        calorieDays={p.foodNotShared ? null : state.calories}
        planByDate={
          !p.foodNotShared && assignments && assignments.length > 0
            ? planDayNames(assignments)
            : null
        }
        online={online}
        offlineLine={
          !online && state.readAt
            ? t("coach:plans.offlineAsOf", {
                name: first,
                time: clock(state.readAt),
              })
            : null
        }
        error={removeFailed ? t("coach:plans.removeFailed") : loadError}
        onAdd={() => setPicking(true)}
        onOpen={setOpenId}
        onMore={setMenuId}
        onShareRecipe={() => setSharing(true)}
        onRetry={() => {
          setRemoveFailed(false);
          void state.reload();
        }}
      />
      {routeWaiting && !pickedPlan ? (
        <Note
          onDismiss={finishRouteSend}
          testID="client-nutrition-send-waiting"
        >
          {t("coach:plans.sendWaiting")}
        </Note>
      ) : null}
      {toast ? (
        <ClientNutritionToast
          text={toast.text(t)}
          onDone={() => setToast(null)}
        />
      ) : null}
      <PlanOpenedSheetPresenter
        visible={!!opened}
        plan={opened?.plan ?? null}
        target={asNutritionTarget(target, p.clientId)}
        clientFirst={first}
        online={online}
        onEdit={() => {
          const planId = opened?.planId;
          setOpenId(null);
          if (planId) editPlan(planId);
        }}
        onClose={() => setOpenId(null)}
      />
      <ActionsSheetPresenter
        visible={!!menu}
        title={menu?.plan.name ?? ""}
        actions={[
          {
            key: "edit",
            title: t("coach:plans.editPlan"),
            subtitle: t("coach:plans.changesReach", { name: first }),
          },
          {
            key: "note",
            title: t("coach:plans.changeNote"),
            subtitle: t("coach:plans.noteHint", { name: first }),
            disabled: !online,
          },
          {
            key: "remove",
            title: t("coach:plans.removeFrom", { name: first }),
            danger: true,
            disabled: !online,
          },
        ]}
        onAction={(key) => {
          const a = menu;
          setMenuId(null);
          if (!a) return;
          if (key === "edit") editPlan(a.planId);
          else if (key === "note") setNoteId(a.id);
          else setRemoveId(a.id);
        }}
        onClose={() => setMenuId(null)}
      />
      <ConfirmSheetPresenter
        visible={!!removeFor}
        title={
          removeFor
            ? t("coach:plans.removeTitle", { name: removeFor.plan.name })
            : ""
        }
        body={t("coach:plans.removeBody", { name: first })}
        confirmLabel={t("coach:plans.removeConfirm")}
        busy={removing}
        onConfirm={async () => {
          if (!removeFor) return;
          const save = startRemove();
          setRemoving(true);
          const result = await api.removeCoachPlanAssignment(
            p.clientId,
            removeFor.id,
          );
          setRemoving(false);
          save.close();
          if (result.ok) void state.reload();
          else setRemoveFailed(true);
        }}
        onClose={() => setRemoveId(null)}
      />
      <PickerSheetPresenter
        visible={picking}
        title={t("coach:plans.addFor", { name: first })}
        options={mine.map((x) => {
          const sent = (assignments ?? []).some((a) => a.planId === x.id);
          return {
            id: x.id,
            title: x.name,
            subtitle: sent
              ? t("coach:plans.alreadyWith", { name: first })
              : mealCount(x.meals.length),
            right: kcalText(x.totals.kcal),
            ...(isLocalPlanId(x.id) && !sent
              ? { subtitle: t("coach:plans.waiting") }
              : {}),
            disabled: sent || isLocalPlanId(x.id),
          };
        })}
        empty={t("coach:plans.libraryEmpty")}
        footerLabel={t("coach:plans.buildFor", { name: first })}
        onFooter={() => {
          setPicking(false);
          router.push(
            `/(app)/coach-meal-plans/edit?client=${encodeURIComponent(p.clientId)}&clientName=${encodeURIComponent(name)}` as never,
          );
        }}
        onPick={(id) => {
          setPicking(false);
          setPickedSendId(id);
        }}
        onClose={() => setPicking(false)}
        testID="client-plan-picker"
      />
      {pickedPlan ? (
        <CoachPlanSendContainer
          key={`picked-${pickedPlan.id}`}
          mode="send"
          plan={pickedPlan}
          client={client}
          target={target}
          onDone={showDone}
          onClose={() => setPickedSendId(null)}
        />
      ) : routePlan ? (
        <CoachPlanSendContainer
          key={`route-${routePlan.id}`}
          mode="send"
          plan={routePlan}
          client={client}
          target={target}
          onDone={showDone}
          onClose={finishRouteSend}
        />
      ) : null}
      {noteFor ? (
        <CoachPlanSendContainer
          mode="note"
          plan={noteFor.plan}
          client={client}
          assignmentId={noteFor.id}
          initialNote={noteFor.note}
          onDone={showDone}
          onClose={() => setNoteId(null)}
        />
      ) : null}
      {sharing ? (
        <CoachRecipeShareContainer
          recipe={null}
          recipes={recipes.data}
          client={client}
          onDone={(message) => showDone(() => message)}
          onClose={() => setSharing(false)}
        />
      ) : null}
    </>
  );
}

function ClientNutritionToast(p: { text: string; onDone: () => void }) {
  return (
    <Note onDismiss={p.onDone} testID="client-nutrition-toast">
      {p.text}
    </Note>
  );
}
