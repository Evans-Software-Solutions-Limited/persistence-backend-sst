import type { ReactElement } from "react";
import type { HomeCoachSection } from "@/domain/services/homeCoach.service";
import { AdherenceLegend } from "@/ui/presenters/coach/AdherenceLegend";
import {
  CoachSessionsSection,
  type CoachSessionsSectionProps,
} from "@/ui/presenters/coachCalendar/CoachSessionsSection";
import { AgendaPillView } from "@/ui/presenters/coachCalendar/calendarKit";
import { TodayShell } from "@/ui/presenters/coachNotifications/TodayTabs";
import { HomeCoachSections } from "@/ui/presenters/home/HomeCoachSections";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  backToEnglish,
  leftAfterGerman,
} from "../../../../__tests__/coachLeftInEnglish";
import {
  CoachYouPresenter,
  type CoachYouPresenterProps,
} from "../CoachYouPresenter";
import { TrainerBannerPresenter } from "../TrainerBannerPresenter";

const noop = () => {};

/** Mounts in English, switches to German, and checks nothing stays English. */
function german(ui: ReactElement) {
  const view = renderWithTheme(ui);
  expect(leftAfterGerman(view)).toEqual([]);
  return view;
}

const YOU: CoachYouPresenterProps = {
  initials: "EH",
  name: "Ellie Hart",
  line: "",
  practice: { state: "error" } as CoachYouPresenterProps["practice"],
  session: { when: "18:00", name: "Upper A", workoutId: "w1" },
  programme: null,
  mealPlan: null,
  isRefreshing: false,
  onRefresh: noop,
  onOpenAthleteMode: noop,
  onStart: noop,
  onPlanTraining: noop,
  onPlanMeals: noop,
  onOpenNotifications: noop,
};

describe("smaller coach screens in German (PER-246)", () => {
  afterEach(backToEnglish);

  it("You: with and without a booked session, and a failed practice card", () => {
    const booked = german(<CoachYouPresenter {...YOU} />);
    expect(booked.getByLabelText("Upper A starten")).toBeTruthy();
    booked.unmount();
    backToEnglish();
    const free = german(
      <CoachYouPresenter
        {...YOU}
        session={null}
        practice={{ state: "loading" } as CoachYouPresenterProps["practice"]}
      />,
    );
    expect(free.getByText("Kein Training gebucht")).toBeTruthy();
    expect(free.getByLabelText("Dein Coaching wird geladen")).toBeTruthy();
  });

  it("the banner over a client's session, live and logged later", () => {
    const live = german(
      <TrainerBannerPresenter
        withClient={{ initials: "SP", name: "Sam" }}
        retroactive={false}
      />,
    );
    expect(live.getByText("LIVE-TRAINING MIT")).toBeTruthy();
    live.unmount();
    backToEnglish();
    const later = german(
      <TrainerBannerPresenter
        withClient={{ initials: "SP", name: "Sam" }}
        retroactive
      />,
    );
    expect(later.getByText("NACHTRAG")).toBeTruthy();
  });

  it("the adherence legend", () => {
    const view = german(<AdherenceLegend onClose={noop} />);
    expect(view.getByText("So wird die Einhaltung bewertet")).toBeTruthy();
    expect(view.getByText(/Kritisch/)).toBeTruthy();
  });

  it("the Today tabs and an answered session's pill", () => {
    const view = german(
      <>
        <TodayShell active="queue" onSelect={noop}>
          {null}
        </TodayShell>
        <AgendaPillView kind="accepted" />
        <AgendaPillView kind="next" />
      </>,
    );
    expect(view.getByText("Kalender")).toBeTruthy();
    expect(view.getByText("Zugesagt")).toBeTruthy();
  });

  it("Home's coach card: a form to fill in and a session to answer", () => {
    const section: HomeCoachSection = {
      relationshipId: "rel",
      coachName: "Jordan",
      title: "Von Jordan",
      due: null,
      next: null,
      items: [
        { kind: "form", id: "f", title: "Ziele", detail: "", late: false },
        {
          kind: "session",
          id: "s",
          title: "Oberkörper",
          detail: "",
          answer: "invited",
          cancelled: false,
          canAnswer: true,
        },
      ],
    };
    const view = german(
      <HomeCoachSections
        sections={[section, { ...section, relationshipId: "r2", items: [] }]}
        onOpenPlan={noop}
        onFillIn={noop}
        onAnswer={noop}
      />,
    );
    expect(view.getByLabelText("Ziele ausfüllen")).toBeTruthy();
    expect(view.getByLabelText("Oberkörper ablehnen")).toBeTruthy();
    expect(view.getByText("Heute nichts fällig")).toBeTruthy();
  });

  it("the athlete's own sessions", () => {
    const row = {
      id: "s",
      title: "Kraft",
      detail: "",
      status: "invited",
      canAnswer: true,
    } as unknown as CoachSessionsSectionProps["rows"][number];
    const view = german(
      <CoachSessionsSection
        rows={[row]}
        more={2}
        note={null}
        onAnswer={noop}
        testID="sessions"
      />,
    );
    expect(view.getByText("Einheiten")).toBeTruthy();
  });
});
