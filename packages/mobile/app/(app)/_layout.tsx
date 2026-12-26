import { Stack } from "expo-router";
import { WeighInSheetContainer } from "@/ui/containers/WeighInSheetContainer";
import { WaterLogSheetContainer } from "@/ui/containers/WaterLogSheetContainer";
import { SleepLogSheetContainer } from "@/ui/containers/SleepLogSheetContainer";
import { AddRecipeMenuContainer } from "../../src/ui/containers/AddRecipeMenuContainer";
import { AssignGoalSheet } from "../../src/ui/presenters/coach/AssignGoalSheet";
import { CoachNoteSheet } from "../../src/ui/presenters/coach/CoachNoteSheet";
import { SendBriefSheet } from "../../src/ui/presenters/coach/SendBriefSheet";
import { SwapWorkoutSheet } from "../../src/ui/presenters/coach/SwapWorkoutSheet";
import { AssignProgramSheet } from "../../src/ui/presenters/coach/AssignProgramSheet";
import { AssignWorkoutSheet } from "../../src/ui/presenters/coach/AssignWorkoutSheet";
import { EditNutritionTargetsSheet } from "../../src/ui/presenters/coach/EditNutritionTargetsSheet";
import { GoalSheet } from "../../src/ui/presenters/GoalSheet";
import { OnePhoneHost } from "../../src/ui/containers/onePhone/OnePhoneHost";
import { ProfileDrawerContainer } from "../../src/ui/containers/ProfileDrawerContainer";
import { QuickActionSheetsContainer } from "../../src/ui/containers/quickActions/QuickActionSheetsContainer";
import { QuickAddSheetContainer } from "../../src/ui/containers/QuickAddSheetContainer";
import { ScanBarcodeSheetContainer } from "../../src/ui/containers/ScanBarcodeSheetContainer";
import { SnapAISheetContainer } from "../../src/ui/containers/SnapAISheetContainer";
import { YourMealsSheetContainer } from "../../src/ui/containers/YourMealsSheetContainer";
import { MealOptionsSheetContainer } from "../../src/ui/containers/MealOptionsSheetContainer";
import { QuickLogSheetContainer } from "../../src/ui/containers/QuickLogSheetContainer";
import { FoodViewSheetContainer } from "../../src/ui/containers/FoodViewSheetContainer";
import { PlanSheetsContainer } from "../../src/ui/containers/PlanSheetsContainer";
import { CoachTranslationSheetContainer } from "../../src/ui/containers/CoachTranslationSheetContainer";
import { DiscardWorkoutConfirmationContainer } from "../../src/ui/containers/DiscardWorkoutConfirmationContainer";
import { ExerciseFiltersProvider } from "../../src/ui/hooks/useExerciseFilters";
import { useAutoRetryOnUpgrade } from "../../src/ui/hooks/useAutoRetryOnUpgrade";
import { useAutoRetryOnWorkoutLimitResolved } from "../../src/ui/hooks/useAutoRetryOnWorkoutLimitResolved";
import { useForegroundSubscriptionRefresh } from "../../src/ui/hooks/useForegroundSubscriptionRefresh";
import { useHealthBodyPushSync } from "../../src/ui/hooks/useHealthBodyPushSync";
import { useHydrateRecentSets } from "../../src/ui/hooks/useHydrateRecentSets";
import { useNotificationBadge } from "../../src/ui/hooks/useNotificationBadge";
import { useNotificationDeepLink } from "../../src/ui/hooks/useNotificationDeepLink";
import { useOfflineDataBootstrap } from "../../src/ui/hooks/useOfflineDataBootstrap";
import { useSyncWorker } from "../../src/ui/hooks/useSyncWorker";
import { usePalette } from "../../src/ui/theme";
import { stackHeader } from "@/ui/navigation/StackHeader";
import { screenBackgroundLayout } from "../../src/ui/components/ScreenBackground";
import { useProgressPhotoUploadWorker } from "@/ui/hooks/useProgressPhotoUploadWorker";
import { useT } from "@/ui/hooks/useT";

/**
 * Routing structure — please preserve when refactoring:
 *
 *   app/(app)/
 *   ├── _layout.tsx                      <-- this file (Stack)
 *   ├── (tabs)/
 *   │   ├── _layout.tsx                  Tabs navigator (Home / Progress / …)
 *   │   ├── exercises.tsx                Exercises TAB (browse + filter rail)
 *   │   └── …
 *   └── exercises/
 *       ├── [id].tsx                     Detail — pushes OVER the tab bar
 *       ├── create.tsx                   Creator — pushes OVER the tab bar
 *       └── filters.tsx                  Modal — presented OVER the tab bar
 *
 * The exercises stack screens live as SIBLINGS of the `(tabs)` group, not
 * nested inside it. This is Expo Router's standard "push over tabs" pattern:
 * the Stack here matches `exercises/[id]`, `exercises/create`, and
 * `exercises/filters` as direct children before descending into `(tabs)`,
 * so `router.push("/(app)/exercises/filters")` resolves correctly despite
 * the tab also being named `exercises`.
 *
 * If you ever move the detail/create/filters files INTO `(tabs)/exercises/`
 * they will render inside the tab bar instead of pushing over it — not what
 * we want. Keep them here.
 */
// PER-167: every screen draws the shared canvas glow (cyan athlete, violet
// coach). Module-level so the navigator config keeps a stable identity.
const SCREEN_LAYOUT = screenBackgroundLayout();

export default function AppLayout() {
  const { color } = usePalette();
  const t = useT();
  // Drain the sync queue on launch + on every foreground transition.
  // Mounted at the authenticated layout root so it runs for the entire
  // signed-in surface and unmounts cleanly on sign-out (auth boundary
  // unmounts this tree).
  useSyncWorker();
  // PER-137: upload progress photos kept on the phone (files don't ride
  // the JSON sync queue).
  useProgressPhotoUploadWorker();
  // M10.6: on a tier upgrade that satisfies blocked entries' verdict,
  // unblock them and flush. Runs alongside the sync worker — they
  // don't interact directly, but `useAutoRetryOnUpgrade` triggers its
  // own `processSyncQueue` call so freshly-unblocked entries land
  // without waiting for the next foreground tick.
  useAutoRetryOnUpgrade();
  // Free-tier "3 workouts TOTAL, over-limit lock" — the DELETE-to-resolve
  // sibling of the auto-retry above. `useAutoRetryOnUpgrade` only fires on
  // a tier transition; a user who resolves by deleting workouts never
  // changes tier, so a `workout_limit_exceeded` blocked entry needs its
  // own trigger keyed on the over-limit verdict itself (Inspector Brad
  // local sweep, HIGH finding).
  useAutoRetryOnWorkoutLimitResolved();
  // Re-validate the shared subscription query on every foreground so the
  // permanently-mounted drawer / eligibility / auto-retry consumers self-heal
  // a failed cold-start fetch without needing a full app restart.
  useForegroundSubscriptionRefresh();
  // 09.6: route notification taps (cold-start + background) to their deep
  // link. Mounted in the authenticated tree so router targets resolve.
  useNotificationDeepLink();
  // Keep the OS app-icon badge in sync with the unread count (launch /
  // foreground / push).
  useNotificationBadge();
  // Cross-device weight sync: push new HealthKit weight/body-fat readings to
  // /measurements on launch + foreground (day-granularity dedup — see hook).
  // Complements useHealthWeightSync (YouContainer), which runs the OTHER
  // direction: coach-logged server rows → HealthKit.
  useHealthBodyPushSync();
  // Fresh-install backfill of the local "Previous" set-hint cache from the
  // server. No-op once the cache has entries, so it effectively only runs on a
  // new install / new device where the hints would otherwise be blank despite
  // the set history being safe on the server.
  useHydrateRecentSets();
  // Populate Fuel, Progress and Exercises read models after login so offline
  // use does not depend on the user having opened every tab while connected.
  useOfflineDataBootstrap();

  return (
    <ExerciseFiltersProvider>
      <Stack
        screenOptions={{
          // Opt-OUT of the native header by default. Every app screen renders
          // its own <HeaderBar>, so a default native header would double up
          // (the recurring "two headers" bug, e.g. /requests). Screens that
          // genuinely want the native header opt in with `headerShown: true`
          // (exercises/filters, sync-blocked, coming-soon below).
          headerShown: false,
          header: stackHeader,
          contentStyle: { backgroundColor: color.$bg },
        }}
        screenLayout={SCREEN_LAYOUT}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="notifications" options={{ headerShown: false }} />
        <Stack.Screen
          name="profile/notifications"
          options={{ headerShown: false }}
        />
        <Stack.Screen name="profile/edit" options={{ headerShown: false }} />
        <Stack.Screen
          name="profile/language"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="profile/appearance"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="profile/food-market"
          options={{ headerShown: false }}
        />
        <Stack.Screen name="profile/health" options={{ headerShown: false }} />
        <Stack.Screen name="profile/privacy" options={{ headerShown: false }} />
        <Stack.Screen
          name="profile/privacy-settings"
          options={{ headerShown: false }}
        />
        <Stack.Screen name="profile/help" options={{ headerShown: false }} />
        <Stack.Screen name="profile/contact" options={{ headerShown: false }} />
        <Stack.Screen name="profile/terms" options={{ headerShown: false }} />
        {/*
          Loadout's athlete flow (spec-21 Phase 2/3).

          `fullScreenModal` keeps this focused, multi-step task isolated while
          workout details remain ordinary pushed pages. Earlier root-mounted
          overlay and RN Modal shapes both failed on device; keeping the flow as
          a route gives it its own react-native-screens view controller and
          preserves the workout beneath it in stack history.

          Owns its own <HeaderBar> per step, so the native header stays off.
        */}
        <Stack.Screen
          name="loadout"
          options={{
            presentation: "fullScreenModal",
            headerShown: false,
            gestureEnabled: false,
          }}
        />
        <Stack.Screen
          name="exercises/[id]/index"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="clients/[id]/index"
          options={{ headerShown: false }}
        />
        <Stack.Screen name="programs/create" options={{ headerShown: false }} />
        <Stack.Screen name="programs/[id]" options={{ headerShown: false }} />
        <Stack.Screen
          name="exercises/[id]/edit"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="exercises/[id]/history"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="exercises/create"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="exercises/filters"
          options={{
            title: t("train:screens.filters"),
            presentation: "modal",
            // The nested stack draws the header.
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="workouts/create"
          options={{
            title: t("train:screens.newWorkout"),
            // All three came from the deleted `reorderModalOptions`. The
            // gesture flag stops the iOS modal dismiss swipe eating this
            // screen's vertical reorder pan; the other two are how the screen
            // has always appeared, and a `fullScreenModal` without
            // `headerShown: false` grows a native header.
            presentation: "fullScreenModal" as const,
            headerShown: false,
            gestureEnabled: false,
          }}
        />
        <Stack.Screen
          name="workouts/[id]/index"
          options={{
            title: t("train:screens.workout"),
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="workouts/[id]/edit"
          options={{
            title: t("train:screens.editWorkout"),
            // All three came from the deleted `reorderModalOptions`. The
            // gesture flag stops the iOS modal dismiss swipe eating this
            // screen's vertical reorder pan; the other two are how the screen
            // has always appeared, and a `fullScreenModal` without
            // `headerShown: false` grows a native header.
            presentation: "fullScreenModal" as const,
            headerShown: false,
            gestureEnabled: false,
          }}
        />
        <Stack.Screen
          name="workouts/library"
          options={{
            title: t("train:screens.workoutLibrary"),
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="session/index"
          options={{
            title: t("train:screens.activeSession"),
            // See `workouts/[id]/edit` above.
            presentation: "fullScreenModal" as const,
            headerShown: false,
            gestureEnabled: false,
          }}
        />
        <Stack.Screen
          name="session/rate"
          options={{
            title: t("train:screens.rateWorkout"),
            presentation: "modal",
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="session/summary"
          options={{
            title: t("train:screens.sessionSummary"),
            presentation: "modal",
            headerShown: false,
          }}
        />
        {/*
          M10.6 sync-blocked review screen. Pushes over the tabs (not
          modal) so the back affordance returns to the Home tab where
          the banner is mounted, preserving the user's mental thread.
        */}
        <Stack.Screen
          name="sync-blocked"
          options={{
            title: t("train:screens.blockedByPlan"),
            headerShown: true,
          }}
        />
        {/*
          M13 sync-hardening sync-failed review screen. Same push-over-
          tabs pattern as sync-blocked, reached from its own banner
          (`SyncFailedBannerMount`) mounted alongside `SyncBlockedBannerMount`
          on the Home tab.
        */}
        <Stack.Screen
          name="sync-failed"
          options={{ title: t("train:screens.syncIssues"), headerShown: true }}
        />
        {/*
          Free-tier "3 workouts TOTAL, over-limit lock" resolution screen.
          Same push-over-tabs + native-header pattern as sync-blocked /
          sync-failed above — reached from a start-workout entry point's
          client-side gate, or from the sync-blocked banner for a
          'workout_limit_exceeded' server deny.
        */}
        <Stack.Screen
          name="workout-limit-locked"
          options={{
            title: t("train:screens.workoutLimit"),
            headerShown: true,
          }}
        />
        {/*
          Generic placeholder route. Renders no <HeaderBar> of its own, so it
          opts back into the native header for a back affordance.
        */}
        <Stack.Screen
          name="coming-soon"
          options={{ title: t("train:screens.comingSoon"), headerShown: true }}
        />
        {/*
          Go-live: real Achievements screen (was coming-soon?feature=
          achievements). Same "no own HeaderBar, native header for the title
          + back affordance" convention as coming-soon above.
        */}
        <Stack.Screen
          name="achievements"
          options={{
            title: t("train:screens.achievements"),
            headerShown: true,
          }}
        />
        {/*
          PER-141 You page: Y2 History (own top bar), Y2b a past workout in
          the end-of-workout carousel (modal over History, like
          session/summary — close returns to the same day), and Y4 Recap.
        */}
        <Stack.Screen name="history" options={{ headerShown: false }} />
        <Stack.Screen
          name="history-workout"
          options={{ presentation: "modal", headerShown: false }}
        />
        <Stack.Screen
          name="recap"
          options={{ presentation: "modal", headerShown: false }}
        />
        {/*
          Cluster 2b account-deletion soft-delete: the restore-account gate.
          AuthGate (app/_layout.tsx) redirects here for a signed-in user
          whose profile carries a non-null `deletedAt`. No back affordance
          by design (native header off) — the user must Restore or Sign out.
        */}
        <Stack.Screen
          name="restore-account"
          options={{ headerShown: false, gestureEnabled: false }}
        />
        {/*
          fuel/recipes (Fuel → Recipes PR1) now owns its own <HeaderBar>
          (back-to-Fuel / Library / +) — native header off, matching every
          other custom-chrome screen.
        */}
        <Stack.Screen name="fuel/recipes" options={{ headerShown: false }} />
        <Stack.Screen
          name="fuel/recipe/[id]"
          options={{ headerShown: false }}
        />
        <Stack.Screen name="fuel/meal/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="fuel/save-meal" options={{ headerShown: false }} />
        {/* Edit recipe / Edit meal: own <HeaderBar>, native header off. */}
        <Stack.Screen
          name="fuel/recipe-edit"
          options={{ headerShown: false }}
        />
        <Stack.Screen name="fuel/meal-edit" options={{ headerShown: false }} />
        {/* PER-132: Add to a meal is a full page with its own header. */}
        <Stack.Screen
          name="fuel/add-to-meal"
          options={{ headerShown: false }}
        />
        {/* PER-133: New / Edit plan (N5), adding food to a plan, shopping list. */}
        <Stack.Screen name="fuel/plan-new" options={{ headerShown: false }} />
        <Stack.Screen name="fuel/plan-edit" options={{ headerShown: false }} />
        <Stack.Screen name="fuel/plan-add" options={{ headerShown: false }} />
        <Stack.Screen
          name="fuel/plans-shopping"
          options={{ headerShown: false }}
        />
        {/* PER-134: Mealprint (N15–N27), one full-screen page. */}
        <Stack.Screen name="fuel/mealprint" options={{ headerShown: false }} />
        {/*
          fuel/targets (M9 PR3) owns its own <HeaderBar> (Cancel/Save) —
          native header off, matching every other custom-chrome screen.
        */}
        <Stack.Screen name="fuel/targets" options={{ headerShown: false }} />
        {/*
          Recipes AI (PR3) — create/import/snap all own their own <HeaderBar>,
          native header off, matching every other custom-chrome screen.
        */}
        <Stack.Screen
          name="fuel/recipe-create"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="fuel/recipe-import"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="fuel/recipe-snap"
          options={{ headerShown: false }}
        />
        {/*
          fuel/preferences (spec-26 T-0.6) — Mealprint food preferences, wizard
          and editor. Owns its own <HeaderBar> (Skip-or-Cancel / Save), so the
          native header is off like every sibling here.
        */}
        <Stack.Screen
          name="fuel/preferences"
          options={{ headerShown: false }}
        />
        {/*
          PER-137 progress photos: Y3 Gallery, Y3b Add photos and the
          athlete's compare (own top bars), and the Y3c viewer full screen.
        */}
        <Stack.Screen name="progress-photos" options={{ headerShown: false }} />
        <Stack.Screen
          name="progress-photos-add"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="progress-photos-compare"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="progress-photo-viewer"
          options={{ presentation: "fullScreenModal", headerShown: false }}
        />
      </Stack>
      {/*
        ProfileDrawerContainer is ALWAYS mounted (sibling of the Stack) — its
        internal <SideMenu> uses the `visible` prop (sourced from
        useDrawer().open) to drive its own slide-in/out animation.
        Conditionally mounting on `open` would unmount the tree the instant
        the user dismisses, killing the slide-out exit. The avatar in every
        screen header opens it via useDrawer().openDrawer.

        Spec: specs/14-navigation/design.md § <ProfileDrawer> mount-point
              specs/14-navigation/tasks.md T-14.5.1
      */}
      <ProfileDrawerContainer />
      {/*
        PER-242: the sheets the coach's quick actions open (pick a client,
        New message, Schedule). Root-mounted so they cover the tab bar.
      */}
      <QuickActionSheetsContainer />
      {/* PER-254: a partner request's sheet, and the waiting workouts list. */}
      <OnePhoneHost />
      {/*
        Home's three quick-log sheets (Weigh in, Water, Sleep). Root-mounted
        (siblings of the Stack) so they overlay the tab bar; each reads
        useHomeSheets().sheet to drive its own slide animation. Home's quick-log
        tiles open them via the store.

        They used to be mounted inside <HomeContainer>, i.e. inside the tab
        scene. That put them ABOVE the in-flow tab bar, and — because gorhom
        measures its PARENT for `containerHeight` — gave them a container ~102pt
        shorter than the window, while <BottomSheet> sizes its body from
        `useWindowDimensions()`. The body overshot the real content box by ~90pt
        (`tall`) / ~61pt (`peek`) and that band was unreachable; on Weigh in it
        held the Save button (Inspector Brad 🟠, PR #336).

        Spec: feedback_sheets_mount_at_root
              specs/06-progress-goals/design.md § Home quick-log
      */}
      <WeighInSheetContainer />
      <WaterLogSheetContainer />
      <SleepLogSheetContainer />
      {/*
        AssignProgramSheet — the coach assign-programme-to-client bottom sheet
        (19-programs STORY-003). Root-mounted (sibling of the Stack) so it
        overlays the tab bar; reads useAssignProgramSheet().open to drive the
        slide animation. The Programs editor's "Assign to client" CTA opens it.

        Spec: feedback_sheets_mount_at_root
      */}
      <AssignProgramSheet />
      {/*
        AssignWorkoutSheet — ad-hoc single-workout assignment from Client Detail
        (19-programs STORY-006). Root-mounted sibling; reads
        useAssignWorkoutSheet().open.
      */}
      <AssignWorkoutSheet />
      {/*
        EditNutritionTargetsSheet + AssignGoalSheet — the M8 Coach Phase 5
        Client Detail quick-action sheets (Macros / Goals). Root-mounted
        siblings (feedback_sheets_mount_at_root); read their zustand open-state
        stores to drive the <BottomSheet> slide animation.
      */}
      <EditNutritionTargetsSheet />
      <AssignGoalSheet />
      {/*
        CoachNoteSheet — the M8 Coach Phase 12 add/edit/delete-note composer.
        Root-mounted sibling (feedback_sheets_mount_at_root); reads
        useCoachNoteSheet().open. Opened from Client Detail's Notes card.
      */}
      <CoachNoteSheet />
      {/*
        SendBriefSheet — the M17 coach "Send brief" composer. Root-mounted
        sibling (feedback_sheets_mount_at_root); reads useSendBriefSheet().open.
        Opened from Client Detail's Quick Actions (Brief).
      */}
      <SendBriefSheet />
      {/*
        SwapWorkoutSheet — the M18 coach "swap this workout" picker. Root-mounted
        sibling (feedback_sheets_mount_at_root); reads useSwapWorkoutSheet().open.
        Opened from a Client Detail Upcoming-sessions row.
      */}
      <SwapWorkoutSheet />
      {/*
        GoalSheet — the athlete's own add/edit-goal sheet (M16 — Athlete
        Training page). Root-mounted sibling (feedback_sheets_mount_at_root);
        reads useGoalSheet().open. Opened from the Train overview's Goals
        section (self-set goals only; coach-assigned goals are view-only).
      */}
      <GoalSheet />
      {/*
        M9 Fuel sheets — root-mounted siblings (feedback_sheets_mount_at_root).
        All three read useFuelSheets().sheet to drive their <BottomSheet>
        visibility; the Fuel screen's Scan / Snap / Search / slot-Add
        affordances open them. Always mounted so the slide-out animates on
        dismiss.

        Spec: specs/milestones/M9-nutrition/FRONTEND_BRIEF.md § Sheets (mounted at root)
              specs/13-nutrition-tracking/design.md § Revised 2026-07-03 › Mobile flow (SnapAISheet)
      */}
      <QuickAddSheetContainer />
      <ScanBarcodeSheetContainer />
      <SnapAISheetContainer />
      {/*
        PER-132 Log drawers — Your meals (N1b), a meal's ⋯ menu, Quick log
        (N2e). Same root-mounted family. PER-134: Mealprint and its locked
        page (N26) are the fuel/mealprint route now.
      */}
      <YourMealsSheetContainer />
      <MealOptionsSheetContainer />
      <QuickLogSheetContainer />
      {/* PER-173: N3 the food view, opened by tapping a logged food. */}
      <FoodViewSheetContainer />
      {/* PER-133 Plan tab sheets: N7 Your plans and C6 a plan from a coach. */}
      <PlanSheetsContainer />
      {/*
        AddRecipeMenuContainer — the Recipes library "+" bottom sheet
        (Recipes AI PR3). Root-mounted sibling (feedback_sheets_mount_at_root);
        reads useAddRecipeMenu().open. Opened from <RecipesLibraryContainer>.
      */}
      <AddRecipeMenuContainer />
      <DiscardWorkoutConfirmationContainer />
      {/* PER-246: options for a coach's translated text. Last, so it opens
          over the sheet showing a coach's meal plan. */}
      <CoachTranslationSheetContainer />
    </ExerciseFiltersProvider>
  );
}
