import "@persistence/i18n/web-coach";
import type { ComponentType } from "react";
import { Navigate, Route, Routes, useParams } from "react-router";
import { CalendarContainer } from "./calendar/CalendarContainer";
import { ClientPage } from "./clients/ClientPage";
import { ClientWorkoutContainer } from "./clients/workout/ClientWorkoutContainer";
import { FinishedWorkoutContainer } from "./clients/workout/FinishedWorkoutContainer";
import { CheckinReviewContainer } from "./checkins/CheckinReviewContainer";
import { ClientsListContainer } from "./clients/ClientsListContainer";
import { FormEditorContainer } from "./forms/FormEditorContainer";
import { FormsLibraryContainer } from "./forms/FormsLibraryContainer";
import { InviteContainer } from "./invite/InviteContainer";
import { InvitedClientContainer } from "./invited/InvitedClientContainer";
import { ResourcesLibraryContainer } from "./resources/ResourcesLibraryContainer";
import { MealPlansLibraryContainer } from "./nutrition/MealPlansLibraryContainer";
import { PlanEditorContainer } from "./nutrition/PlanEditorContainer";
import { SetupContainer } from "./setup/SetupContainer";
import { CoachLayout } from "./shell/CoachLayout";
import { CoachCallback, CoachSignIn } from "./shell/CoachSignIn";
import { CoachJoin } from "./join/CoachJoin";
import { CoachJoinDone } from "./join/CoachJoinDone";
import {
  CoachForgotPassword,
  CoachSetPassword,
} from "./shell/CoachPasswordReset";
import { WhoContainer } from "./who/WhoContainer";
import { MessagesPage } from "./chat/MessagesPage";
import { NotificationSettingsContainer } from "./notifications/NotificationSettingsContainer";
import { NotificationsContainer } from "./notifications/NotificationsContainer";
import { TodayContainer } from "./notifications/TodayContainer";
import { PerParam } from "./library/PerParam";
import { ProgrammeBuilderContainer } from "./library/ProgrammeBuilderContainer";
import { ProgrammeDetailContainer } from "./library/ProgrammeDetailContainer";
import { ProgrammesLibraryContainer } from "./library/ProgrammesLibraryContainer";
import { WorkoutBuilderContainer } from "./library/WorkoutBuilderContainer";
import { WorkoutsLibraryContainer } from "./library/WorkoutsLibraryContainer";
import { CancelPlanPage } from "./you/CancelPlanPage";
import { YouContainer } from "./you/YouContainer";
import { SetupChecklistContainer } from "./you/SetupChecklistContainer";

/**
 * Remount a screen for each client profile. A route that only changes
 * `:profileId` (e.g. a history jump between two clients' set-up pages) would
 * otherwise keep one client's unsaved drafts and save them into the other.
 */
export function PerProfile({ screen: Screen }: { screen: ComponentType }) {
  const { profileId } = useParams();
  return <Screen key={profileId} />;
}

/**
 * The web coach workspace (PER-124), mounted at `/coach/*` and loaded as its
 * own chunk. The marketing nav and footer link to its sign-in (PER-146).
 */
export default function CoachApp() {
  return (
    <Routes>
      <Route path="login" element={<CoachSignIn />} />
      <Route path="callback" element={<CoachCallback />} />
      {/* Web coach sign-up and checkout (Brad, 9 Dec 2026). */}
      <Route path="join" element={<CoachJoin />} />
      <Route path="join/done" element={<CoachJoinDone />} />
      {/* Outside the layout: a coach whose card failed can't open You. */}
      <Route path="cancel" element={<CancelPlanPage />} />
      {/* PER-162: forgot password, as on the app. */}
      <Route path="forgot-password" element={<CoachForgotPassword />} />
      <Route path="reset-password" element={<CoachSetPassword />} />
      <Route element={<CoachLayout />}>
        {/* PER-131: the workspace opens on Today (Brad, 29 Nov). */}
        <Route index element={<Navigate to="/coach/today" replace />} />
        <Route path="clients" element={<ClientsListContainer />} />
        <Route path="clients/new" element={<WhoContainer />} />
        <Route
          path="clients/invited/:profileId"
          element={<PerProfile screen={InvitedClientContainer} />}
        />
        <Route
          path="clients/invited/:profileId/who"
          element={<PerProfile screen={WhoContainer} />}
        />
        <Route
          path="clients/invited/:profileId/setup/:section?"
          element={<PerProfile screen={SetupContainer} />}
        />
        <Route
          path="clients/invited/:profileId/invite"
          element={<PerProfile screen={InviteContainer} />}
        />
        <Route path="clients/:clientId/:tab?" element={<ClientPage />} />
        {/* PER-262: change a client's workout (C13). */}
        <Route
          path="clients/:clientId/training/workouts/:workoutId"
          element={<ClientWorkoutContainer />}
        />
        <Route
          path="clients/:clientId/training/sessions/:sessionId"
          element={<FinishedWorkoutContainer />}
        />
        <Route
          path="clients/:clientId/check-ins/:responseId"
          element={<CheckinReviewContainer />}
        />
        {/* PER-129: Library → Forms (C10a–c). */}
        <Route
          path="library"
          element={<Navigate to="/coach/library/forms" replace />}
        />
        <Route path="library/forms" element={<FormsLibraryContainer />} />
        <Route path="library/forms/new" element={<FormEditorContainer />} />
        <Route
          path="library/forms/:formId/edit"
          element={<FormEditorContainer />}
        />
        <Route
          path="library/forms/:formId/:action?"
          element={<FormsLibraryContainer />}
        />
        {/* PER-143: Library → Resources (C5b). */}
        <Route
          path="library/resources"
          element={<ResourcesLibraryContainer />}
        />
        {/* PER-135: Library → Meal plans (C1). */}
        <Route
          path="library/meal-plans"
          element={<MealPlansLibraryContainer />}
        />
        <Route
          path="library/meal-plans/new"
          element={<PlanEditorContainer />}
        />
        <Route
          path="library/meal-plans/:planId/edit"
          element={<PlanEditorContainer key="edit" />}
        />
        {/* PER-136: Messages (C6a). */}
        <Route path="messages/:channelId?" element={<MessagesPage />} />
        {/* PER-131: Today (C2a), Notifications (C10e) and settings (C6b). */}
        <Route path="today" element={<TodayContainer />} />
        <Route path="notifications" element={<NotificationsContainer />} />
        {/* PER-217: settings moved under You; the old path still works. */}
        <Route
          path="notifications/settings"
          element={<Navigate to="/coach/you/notifications" replace />}
        />
        {/* Absolute: a relative target under a splat resolves from the
            unknown path itself and keeps appending to it. */}
        <Route path="*" element={<Navigate to="/coach/today" replace />} />
        {/* PER-144: Today → Calendar (C4a). Routes rank by how specific
            they are, so this still wins over the catch-all above. */}
        <Route path="today/calendar" element={<CalendarContainer />} />
        {/* PER-152: Library → Workouts and Programmes (C12). */}
        <Route path="library/workouts" element={<WorkoutsLibraryContainer />} />
        <Route
          path="library/workouts/new"
          element={<WorkoutBuilderContainer key="new" />}
        />
        <Route
          path="library/workouts/:workoutId/edit"
          element={
            <PerParam name="workoutId" screen={WorkoutBuilderContainer} />
          }
        />
        <Route
          path="library/programmes"
          element={<ProgrammesLibraryContainer />}
        />
        <Route
          path="library/programmes/new"
          element={<ProgrammeBuilderContainer key="new" />}
        />
        <Route
          path="library/programmes/:programId"
          element={<ProgrammeDetailContainer />}
        />
        <Route
          path="library/programmes/:programId/edit"
          element={
            <PerParam name="programId" screen={ProgrammeBuilderContainer} />
          }
        />
        {/* PER-217: You (C9a) and its Notifications settings (C6b). */}
        <Route path="you" element={<YouContainer />} />
        <Route
          path="you/notifications"
          element={<NotificationSettingsContainer />}
        />
        <Route path="you/setup" element={<SetupChecklistContainer />} />
      </Route>
    </Routes>
  );
}
