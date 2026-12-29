import Elysia from "elysia";
// PER-108 (BE-A1, design A) — coaching relationships and client onboarding,
// grouped into one sub-app so api.ts adds ONE `.use()` to the root chain (a
// flat root chain trips TS2589; see coachClientOffboardingRoutes.ts). Each
// handler defines its own absolute paths, so grouping adds no prefix.
import { clientProfilesHandler } from "./coaching/clientProfilesHandler";
import {
  clientSettingsHandler,
  declarationHandler,
  invitePreviewHandler,
  myCoachingHandler,
} from "./coaching/coachingHandlers";
// PER-116 (BE-C1, design C) — coach forms, send rules, requests and responses.
import { coachFormsRoutes } from "./coaching/forms/formsHandlers";
// PER-123 (BE-I2, design I C4) — coach calendar, sessions and bookings.
import { coachSessionsRoutes } from "./coaching/sessions/sessionsHandlers";
// PER-117 (BE-C2, design C D4) — coach notifications, Today and settings.
import { coachNotificationsRoutes } from "./coaching/events/coachNotificationsHandlers";
// PER-121 (BE-F1, design F) — progress photos, the coach gallery and private
// media uploads (form photo answers, coach resource files).
import { privateMediaRoutes } from "./media/mediaHandlers";
// PER-122 (BE-I1, design I) — coach resources library, assignment, opened.
import { coachResourcesRoutes } from "./coaching/resources/resourcesHandlers";
// PER-120 (BE-E1b, design E) — chat tokens and channels (coaches and athletes).
import { chatRoutes } from "./chat/chatHandlers";
import { translationReportRoutes } from "./translation/translationReportHandler";
import { translationConsentRoutes } from "./translation/translationConsentHandler";
import { emailUpdatesRoutes } from "./emailUpdates/emailUpdatesHandler";
// PER-159 — reads for the coach client Overview / Training sections.
import { clientSectionsRoutes } from "./coaching/clientSections/clientSectionsHandlers";
// PER-217 — the coach's practice numbers for the web You place (C9a).
import { practiceHandler } from "./coaching/practice/practiceHandlers";
// PER-214 — Quick edit applied to the rest of one client's programme.
import { trainersClientProgrammeWorkoutSwapHandler } from "./trainers/clients/trainersClientProgrammeWorkoutSwapHandler";
// PER-212 PR B — the coach read of Sleep and heart data (held off by its flag).
import { coachSleepHandler } from "./coaching/sleep/coachSleepHandlers";

export const coachingRoutes = new Elysia()
  .use(clientProfilesHandler)
  .use(clientSettingsHandler)
  .use(declarationHandler)
  .use(invitePreviewHandler)
  .use(myCoachingHandler)
  .use(coachSessionsRoutes)
  .use(coachFormsRoutes)
  .use(coachNotificationsRoutes)
  .use(privateMediaRoutes)
  .use(coachResourcesRoutes)
  .use(chatRoutes)
  .use(translationReportRoutes)
  .use(translationConsentRoutes)
  .use(emailUpdatesRoutes)
  .use(clientSectionsRoutes)
  .use(practiceHandler)
  .use(trainersClientProgrammeWorkoutSwapHandler)
  .use(coachSleepHandler);
