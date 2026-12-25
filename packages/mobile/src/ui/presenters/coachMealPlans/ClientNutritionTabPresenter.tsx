import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";

import { IconApple } from "@/ui/components/icons";

import {
  EyebrowHead,
  LinkButton,
  Note,
  StatusPill,
  type PillTone,
} from "@/ui/presenters/coachForms/kit";
import type { CoachCalorieAdherence } from "@/domain/models/coachMealPlans";
import { CalorieDaysPresenter } from "@/ui/presenters/coach/AdherencePresenters";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

export type NutritionPlanRow = {
  assignmentId: string;
  name: string;
  /** "5 meals · 2,476 planned" */
  planned: string;
  status: string;
  tone: PillTone;
};

export type ClientNutritionTabProps = {
  clientFirst: string;
  /** "2,500 kcal · 180P 300C 70F", or null without a target. */
  target: string | null;
  /** "Set by you" / "Sam’s own target". */
  targetBy: string | null;
  rows: readonly NutritionPlanRow[] | null;
  loggedThisWeek: string | null;
  /** "5 of 7 days on target · 1 not logged" (PER-114). */
  calories: string | null;
  online: boolean;
  /** "Offline · showing Sam as of 09:14". */
  offlineLine: string | null;
  error: string | null;
  onAdd: () => void;
  onOpen: (assignmentId: string) => void;
  onMore: (assignmentId: string) => void;
  onShareRecipe: () => void;
  onRetry: () => void;
  /**
   * PER-127: the calorie report with its days. When it has days, the
   * per-day list (C3.2b) takes the place of the one-line calories section.
   */
  calorieDays?: CoachCalorieAdherence | null;
  /** PER-191: each day's plan for the 7-day list's Plan column. */
  planByDate?: Record<string, string> | null;
};

/**
 * C3.2b iPhone · Nutrition: the client's plans, their target, adherence.
 * PER-191 follows the canvas's order and cards: each plan is a card with
 * its status ("Sent 2 days ago · not opened", "In Sam's plans · used 9
 * days"), the client's target sits in the dashed card after the plans, and
 * the 7-day list has a Plan column. Plans have no target of their own yet,
 * so the dashed card keeps the title "Target" (not "Days without a plan").
 */
export function ClientNutritionTabPresenter(p: ClientNutritionTabProps) {
  const { color, edge, pick } = usePalette();
  const t = useT();
  return (
    <View paddingHorizontal={20} paddingTop={12} testID="client-nutrition-tab">
      {p.offlineLine ? (
        <Note testID="client-nutrition-offline">{p.offlineLine}</Note>
      ) : null}
      {p.error ? (
        <Note testID="client-nutrition-error" onDismiss={p.onRetry}>
          {p.error}
        </Note>
      ) : null}

      <View marginTop={12}>
        <EyebrowHead
          title={
            p.rows
              ? t("coach:plans.titleCount", { number: p.rows.length })
              : t("coach:plans.title")
          }
          onAdd={p.online ? p.onAdd : undefined}
          addLabel={t("coach:plans.addFor", { name: p.clientFirst })}
          testID="client-nutrition-plans"
        />
        {p.rows === null ? (
          <Text fontFamily="$body" fontSize={13} color="$text3">
            {t("loadingEllipsis")}
          </Text>
        ) : p.rows.length === 0 ? (
          <Text
            fontFamily="$body"
            fontSize={12.5}
            color="$text3"
            testID="client-nutrition-empty"
          >
            {t("coach:plans.none", { name: p.clientFirst })}
          </Text>
        ) : (
          p.rows.map((r) => (
            <View
              key={r.assignmentId}
              flexDirection="row"
              alignItems="flex-start"
              gap={10}
              marginTop={10}
              padding={14}
              borderRadius={14}
              borderWidth={1}
              borderColor="$border"
              backgroundColor={pick("rgba(255,255,255,0.02)", color.$surface)}
              testID={`client-plan-card-${r.assignmentId}`}
            >
              <Pressable
                style={{ flex: 1 }}
                onPress={() => p.onOpen(r.assignmentId)}
                accessibilityRole="button"
                accessibilityLabel={t("coach:plans.open", { name: r.name })}
                testID={`client-plan-${r.assignmentId}`}
              >
                <View gap={4}>
                  <View flexDirection="row" alignItems="center" gap={8}>
                    <IconApple size={16} color={color.$accentTrainerText} />
                    <Text
                      flex={1}
                      fontFamily="$body"
                      fontWeight="700"
                      fontSize={15}
                      color="$text"
                      numberOfLines={1}
                    >
                      {r.name}
                    </Text>
                  </View>
                  <Text fontFamily="$body" fontSize={12} color="$text3">
                    {r.planned}
                  </Text>
                  <View flexDirection="row" marginTop={4}>
                    <StatusPill
                      tone={r.tone}
                      text={r.status}
                      testID={`client-plan-status-${r.assignmentId}`}
                    />
                  </View>
                </View>
              </Pressable>
              <Pressable
                onPress={() => p.onMore(r.assignmentId)}
                accessibilityRole="button"
                accessibilityLabel={t("coach:plans.options", { name: r.name })}
                hitSlop={10}
                testID={`client-plan-more-${r.assignmentId}`}
              >
                <Text fontFamily="$body" fontSize={18} color="$text2">
                  ⋯
                </Text>
              </Pressable>
            </View>
          ))
        )}
        {p.loggedThisWeek ? (
          <Text
            fontFamily="$body"
            fontSize={12.5}
            color="$text3"
            marginTop={8}
            testID="client-nutrition-logged"
          >
            {p.loggedThisWeek}
          </Text>
        ) : null}
        <LinkButton
          onPress={p.onShareRecipe}
          disabled={!p.online}
          testID="client-nutrition-share"
        >
          {t("coach:plans.shareRecipeWith", { name: p.clientFirst })}
        </LinkButton>
      </View>

      <View
        marginTop={14}
        padding={14}
        borderRadius={14}
        borderWidth={1}
        borderStyle="dashed"
        borderColor={pick("rgba(45,212,191,0.35)", edge("primary", 0.35))}
        gap={4}
        testID="client-nutrition-target-card"
      >
        <Text fontFamily="$body" fontWeight="700" fontSize={15} color="$text">
          {t("coach:plans.target")}
        </Text>
        {p.target ? (
          <View gap={2} testID="client-nutrition-target">
            <Text fontFamily="$mono" fontSize={14} color="$text">
              {p.target}
            </Text>
            <Text fontFamily="$body" fontSize={12} color="$text3">
              {t("coach:plans.measured", { setBy: p.targetBy })}
            </Text>
          </View>
        ) : (
          <Text
            fontFamily="$body"
            fontSize={12.5}
            color="$text3"
            testID="client-nutrition-no-target"
          >
            {t("coach:plans.noTarget", { name: p.clientFirst })}
          </Text>
        )}
      </View>

      {p.calorieDays?.perDay?.length ? (
        <CalorieDaysPresenter
          calories={p.calorieDays}
          planByDate={p.planByDate}
        />
      ) : p.calories ? (
        <View marginTop={12} testID="client-nutrition-calories">
          <EyebrowHead title={t("coach:plans.caloriesLast7")} />
          <Text fontFamily="$body" fontSize={14} color="$text">
            {p.calories}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
