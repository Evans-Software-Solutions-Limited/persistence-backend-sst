import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useT } from "@/lib/useT";
import { isCoachApiError } from "../api/coachApi";
import type { CoachRecipe, RosterClient } from "../api/types";
import {
  COACH_NETWORK_MODE,
  coachKeys,
  useCoachApi,
  useOnline,
} from "../hooks/coachQueries";
import { kcalText, recipePortion } from "../lib/mealPlans";
import { firstName } from "../lib/people";
import { Dialog, Notice } from "../ui/parts";

/**
 * Share a recipe with a client (Design D: coach → client only). The client
 * gets their own copy with attribution; sharing the same recipe again is a
 * no-op on the server. Needs a connection.
 */
export function ShareRecipeContainer({
  recipe,
  client,
  clients,
  onDone,
  onClose,
}: {
  /** Library: the recipe is chosen, pick a client. */
  recipe: CoachRecipe | null;
  /** Client tab: the client is known, pick a recipe. */
  client: RosterClient | null;
  clients?: RosterClient[];
  onDone: (message: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const api = useCoachApi();
  const online = useOnline();
  const recipes = useQuery({
    queryKey: coachKeys.recipes,
    queryFn: () => api.recipes(),
    enabled: !recipe,
    networkMode: COACH_NETWORK_MODE,
  });
  const [clientId, setClientId] = useState<string | null>(client?.id ?? null);
  const [recipeId, setRecipeId] = useState<string | null>(recipe?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosenClient =
    client ?? clients?.find((c) => c.id === clientId) ?? null;
  const chosenRecipe =
    recipe ?? recipes.data?.find((r) => r.id === recipeId) ?? null;

  return (
    <ShareRecipeDialog
      recipe={recipe}
      recipes={recipe ? null : (recipes.data ?? null)}
      recipeId={recipeId}
      clientName={client?.name ?? null}
      clients={client ? null : (clients ?? [])}
      clientId={clientId}
      busy={busy}
      offline={!online}
      error={error}
      onRecipe={setRecipeId}
      onClient={setClientId}
      onClose={onClose}
      onShare={async () => {
        if (!chosenClient || !chosenRecipe) return;
        setBusy(true);
        setError(null);
        try {
          const shared = await api.shareRecipe(
            chosenClient.id,
            chosenRecipe.id,
          );
          const first = firstName(chosenClient.name);
          onDone(
            shared.created
              ? t("webCoachTools:shareRecipe.shared", {
                  recipe: chosenRecipe.name,
                  name: first,
                })
              : t("webCoachTools:shareRecipe.already", {
                  name: first,
                  recipe: chosenRecipe.name,
                }),
          );
        } catch (e) {
          setError(
            isCoachApiError(e) && e.offline
              ? t("webCoachTools:shareRecipe.retryOffline")
              : isCoachApiError(e) && e.status === 404
                ? t("webCoachTools:shareRecipe.gone")
                : isCoachApiError(e)
                  ? e.message
                  : t("webCoachTools:shareRecipe.failed"),
          );
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}

export function ShareRecipeDialog(p: {
  recipe: CoachRecipe | null;
  recipes: CoachRecipe[] | null;
  recipeId: string | null;
  clientName: string | null;
  clients: RosterClient[] | null;
  clientId: string | null;
  busy: boolean;
  offline: boolean;
  error: string | null;
  onRecipe: (id: string) => void;
  onClient: (id: string) => void;
  onShare: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const first = p.clientName ? firstName(p.clientName) : null;
  return (
    <Dialog
      title={
        first
          ? t("webCoachTools:shareRecipe.titleNamed", { name: first })
          : t("webCoachTools:shareRecipe.title")
      }
      onClose={p.onClose}
    >
      <div style={{ display: "grid", gap: 14 }}>
        {p.recipe && (
          <div>
            <b>{p.recipe.name}</b>
            <div className="hint">
              {t("webCoachTools:shareRecipe.kcalPortion", {
                kcal: kcalText(recipePortion(p.recipe).kcal),
              })}
            </div>
          </div>
        )}
        {p.recipes && (
          <label className="fl">
            {t("webCoachTools:shareRecipe.recipe")}
            <select
              className="fld"
              value={p.recipeId ?? ""}
              onChange={(e) => p.onRecipe(e.target.value)}
            >
              <option value="" disabled>
                {p.recipes.length === 0
                  ? t("webCoachTools:shareRecipe.noRecipes")
                  : t("webCoachTools:shareRecipe.chooseRecipe")}
              </option>
              {p.recipes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {p.clients && (
          <label className="fl">
            {t("webCoachTools:shareRecipe.shareWith")}
            <select
              className="fld"
              value={p.clientId ?? ""}
              onChange={(e) => p.onClient(e.target.value)}
            >
              <option value="" disabled>
                {t("webCoachTools:shareRecipe.chooseClient")}
              </option>
              {p.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <p className="hint" style={{ margin: 0 }}>
          {first
            ? t("webCoachTools:shareRecipe.copyNamed", { name: first })
            : t("webCoachTools:shareRecipe.copy")}
        </p>
        {p.offline && (
          <Notice tone="info">{t("webCoachTools:shareRecipe.offline")}</Notice>
        )}
        {p.error && <Notice tone="error">{p.error}</Notice>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" className="btn ghost sm" onClick={p.onClose}>
            {t("common:cancel")}
          </button>
          <button
            type="button"
            className="btn v sm"
            disabled={
              p.busy ||
              p.offline ||
              !(p.recipe || p.recipeId) ||
              !(p.clientName || p.clientId)
            }
            onClick={p.onShare}
          >
            {p.busy
              ? t("webCoachTools:shareRecipe.sharing")
              : t("webCoachTools:shareRecipe.share")}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
