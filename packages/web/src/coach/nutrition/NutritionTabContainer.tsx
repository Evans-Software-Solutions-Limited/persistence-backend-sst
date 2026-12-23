import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/lib/useT";
import { isCoachApiError } from "../api/coachApi";
import type { LibraryPlan, RosterClient } from "../api/types";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
  useCoachProfile,
  useOnline,
} from "../hooks/coachQueries";
import { calorieLine, kcalText, loggedThisWeek } from "../lib/mealPlans";
import { clockTime, firstName } from "../lib/people";
import { notShared, onlyTheyCanChange } from "../lib/sharing";
import { Dialog, Toast } from "../ui/parts";
import { NutritionTab } from "./NutritionTab";
import { SendPlanContainer } from "./SendPlanContainer";
import { TargetsContainer } from "./TargetsDialog";
import { ShareRecipeContainer } from "./ShareRecipeContainer";

/**
 * C3.2 Nutrition tab (`/coach/clients/:clientId/nutrition`). `?send=<planId>`
 * opens Send for that plan (a plan just built for this client).
 */
export function NutritionTabContainer({ client }: { client: RosterClient }) {
  const t = useT();
  const api = useCoachApi();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const online = useOnline();
  const profile = useCoachProfile();
  const [search, setSearch] = useSearchParams();
  const first = firstName(client.name);
  const key = coachKeys.clientMealPlans(client.id);

  const plans = useQuery({
    queryKey: key,
    queryFn: () => api.clientMealPlans(client.id),
    networkMode: COACH_NETWORK_MODE,
  });
  const adherence = useQuery({
    queryKey: coachKeys.clientAdherence(client.id),
    queryFn: () => api.clientAdherence(client.id),
    networkMode: COACH_NETWORK_MODE,
    retry: false,
  });
  const library = useQuery({
    queryKey: coachKeys.libraryPlans,
    queryFn: () => api.libraryPlans(),
    networkMode: COACH_NETWORK_MODE,
  });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [noteId, setNoteId] = useState<string | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [picking, setPicking] = useState(false);
  const [sendId, setSendId] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // Hide the toast after 2.5 s. The timer is cleared when the toast changes or
  // the page unmounts, so it never sets state on an unmounted page.
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2500);
    return () => window.clearTimeout(timer);
  }, [toast]);
  // PER-205: Edit targets for a plan (its assignment id), or "own".
  const [targetsFor, setTargetsFor] = useState<string | null>(null);
  // PER-205: "Sent 2 days ago" is counted from when the tab opened.
  const [now] = useState(() => new Date());

  const assignments = plans.data?.assignments ?? null;
  const find = (id: string | null) =>
    assignments?.find((a) => a.id === id) ?? null;
  const sendParam = search.get("send");
  const sendPlan: LibraryPlan | null =
    library.data?.find((p) => p.id === (sendId ?? sendParam)) ?? null;
  const noteFor = find(noteId);
  // PER-225: Food not shared leaves calories out of the report; say why
  // instead of dropping the block (iPhone's `foodNotShared`).
  const foodNotShared =
    adherence.data?.sharing?.food === false || plans.data?.foodShared === false;
  const calories = foodNotShared
    ? `${notShared()}. ${onlyTheyCanChange(first)}`
    : adherence.data?.calories
      ? calorieLine(adherence.data.calories)
      : null;

  function closeSend() {
    setSendId(null);
    if (sendParam) {
      search.delete("send");
      setSearch(search, { replace: true });
    }
  }

  function done(message: string) {
    closeSend();
    setNoteId(null);
    setSharing(false);
    setTargetsFor(null);
    setToast(message);
  }

  const loadError =
    plans.isError && !plans.data
      ? online
        ? t("webCoachTools:nutritionTab.loadFailed", { name: first })
        : t("webCoachTools:nutritionTab.loadOffline", { name: first })
      : null;

  return (
    <>
      <NutritionTab
        clientFirst={first}
        clientId={client.id}
        coachId={profile.data?.id ?? null}
        assignments={assignments ?? (plans.isError ? [] : null)}
        target={plans.data?.target ?? null}
        calories={calories}
        calorieDays={foodNotShared ? null : (adherence.data?.calories ?? null)}
        week={foodNotShared ? null : (plans.data?.week ?? null)}
        now={now}
        onEditTargets={setTargetsFor}
        onEditOwnTarget={() => setTargetsFor("own")}
        loggedThisWeek={assignments ? loggedThisWeek(assignments) : 0}
        selectedId={selectedId}
        menuFor={find(menuId)}
        confirmRemove={find(removeId)}
        removing={removing}
        offlineAsOf={
          online
            ? null
            : plans.dataUpdatedAt
              ? clockTime(plans.dataUpdatedAt)
              : null
        }
        error={error ?? loadError}
        onSelect={setSelectedId}
        onAdd={() => setPicking(true)}
        onShareRecipe={() => setSharing(true)}
        onMenu={setMenuId}
        onEditPlan={(planId) =>
          void navigate(
            `/coach/library/meal-plans/${planId}/edit?client=${client.id}`,
          )
        }
        onChangeNote={(id) => {
          setMenuId(null);
          setNoteId(id);
        }}
        onAskRemove={(id) => {
          setMenuId(null);
          setRemoveId(id);
        }}
        onCancelRemove={() => setRemoveId(null)}
        onConfirmRemove={async () => {
          if (!removeId) return;
          setRemoving(true);
          setError(null);
          try {
            await api.removeAssignment(client.id, removeId);
            await queryClient.invalidateQueries({ queryKey: key });
            setRemoveId(null);
          } catch (e) {
            setRemoveId(null);
            setError(
              isCoachApiError(e) && e.offline
                ? t("webCoachTools:nutritionTab.removeOffline")
                : t("webCoachTools:nutritionTab.removeFailed"),
            );
          } finally {
            setRemoving(false);
          }
        }}
      />
      {picking && (
        <PickPlanDialog
          clientFirst={first}
          plans={library.data ?? (library.isError ? [] : null)}
          sentPlanIds={new Set((assignments ?? []).map((a) => a.planId))}
          onPick={(id) => {
            setPicking(false);
            setSendId(id);
          }}
          onBuild={() =>
            void navigate(`/coach/library/meal-plans/new?client=${client.id}`)
          }
          onClose={() => setPicking(false)}
        />
      )}
      {sendPlan && (
        <SendPlanContainer
          mode="send"
          plan={sendPlan}
          client={client}
          onDone={done}
          onClose={closeSend}
        />
      )}
      {noteFor && (
        <SendPlanContainer
          mode="note"
          plan={noteFor.plan}
          client={client}
          assignmentId={noteFor.id}
          initialNote={noteFor.note}
          onDone={done}
          onClose={() => setNoteId(null)}
        />
      )}
      {sharing && (
        <ShareRecipeContainer
          recipe={null}
          client={client}
          onDone={done}
          onClose={() => setSharing(false)}
        />
      )}
      {targetsFor === "own" && (
        <TargetsContainer
          mode="own"
          clientId={client.id}
          clientFirst={first}
          initial={plans.data?.target ?? null}
          waterCups={plans.data?.target?.waterCups}
          onDone={done}
          onClose={() => setTargetsFor(null)}
        />
      )}
      {targetsFor && find(targetsFor) && (
        <TargetsContainer
          mode="plan"
          clientId={client.id}
          clientFirst={first}
          planName={find(targetsFor)!.plan.name}
          assignmentId={targetsFor}
          initial={find(targetsFor)!.targets ?? null}
          onDone={done}
          onClose={() => setTargetsFor(null)}
        />
      )}
      {toast && <Toast text={toast} />}
    </>
  );
}

/** "+ Add": pick a plan from the library, or build a new one for this client. */
export function PickPlanDialog({
  clientFirst,
  plans,
  sentPlanIds,
  onPick,
  onBuild,
  onClose,
}: {
  clientFirst: string;
  plans: LibraryPlan[] | null;
  sentPlanIds: Set<string>;
  onPick: (planId: string) => void;
  onBuild: () => void;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Dialog
      title={t("webCoachTools:nutritionTab.addPlanTitle", {
        name: clientFirst,
      })}
      onClose={onClose}
    >
      <div style={{ display: "grid", gap: 6 }}>
        {plans === null ? (
          <p className="sub">{t("common:loadingEllipsis")}</p>
        ) : plans.length === 0 ? (
          <p className="hint">{t("webCoachTools:nutritionTab.emptyLibrary")}</p>
        ) : (
          plans.map((p) => {
            const sent = sentPlanIds.has(p.id);
            return (
              <button
                key={p.id}
                type="button"
                className="row"
                disabled={sent}
                onClick={() => onPick(p.id)}
              >
                <span className="tx">
                  <span className="n">{p.name}</span>
                  <span className="s">
                    {sent
                      ? t("webCoachTools:nutritionTab.alreadyWith", {
                          name: clientFirst,
                        })
                      : t("webCoachTools:mealPlans.meals", {
                          count: p.meals.length,
                        })}
                  </span>
                </span>
                <span className="mono">{kcalText(p.totals.kcal)}</span>
              </button>
            );
          })
        )}
        <button type="button" className="btn ghost sm" onClick={onBuild}>
          {t("webCoachTools:nutritionTab.buildNew", { name: clientFirst })}
        </button>
      </div>
    </Dialog>
  );
}
