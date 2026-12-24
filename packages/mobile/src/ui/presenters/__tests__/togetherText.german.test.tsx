import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";
import React from "react";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { omission } from "@/domain/services/togetherOmissions";
import type { TogetherWorkoutReview } from "@/domain/ports/togetherWorkout.port";
import { refusedCopy } from "@/domain/services/chat.service";
import { ChatThreadPresenter } from "../chat/ChatThreadPresenter";
import { TogetherAudienceOptions } from "../TogetherAudienceOptions";
import { TogetherJoiningPresenter } from "../TogetherJoiningPresenter";
import { TogetherLeaveSheet } from "../TogetherLeaveSheet";
import {
  TogetherPartnersPresenter,
  type TogetherPartnersPresenterProps,
} from "../TogetherPartnersPresenter";
import { TogetherRecoveryPresenter } from "../TogetherRecoveryPresenter";
import { TogetherWorkoutRow } from "../TogetherWorkoutRow";

jest.mock("@/ui/components/foundation/BottomSheet", () => ({
  BottomSheet: (p: { visible: boolean; children: React.ReactNode }) =>
    p.visible ? <>{p.children}</> : null,
}));

beforeEach(() => setCurrentLanguage("de"));
afterEach(() => act(() => setCurrentLanguage("en")));

const nothing = jest.fn();
const partners = (
  over: Partial<TogetherPartnersPresenterProps> = {},
): TogetherPartnersPresenterProps => ({
  tab: "Partners",
  onTab: jest.fn(),
  onCancelScan: nothing,
  codeReady: false,
  codeOffered: true,
  onRetryCode: nothing,
  onCopyLink: nothing,
  onShareLink: nothing,
  onScan: nothing,
  finding: false,
  onFinding: nothing,
  code: "",
  onCode: nothing,
  codeValid: false,
  onResolve: nothing,
  query: "",
  onQuery: nothing,
  onSearch: nothing,
  busy: false,
  loading: false,
  available: true,
  error: "",
  notice: "",
  friends: [],
  requests: [],
  results: [],
  offers: [],
  reporting: false,
  onReporting: nothing,
  selected: null,
  selectedOffer: null,
  onRefresh: nothing,
  onBack: nothing,
  onSelect: nothing,
  onRequest: nothing,
  onDecide: nothing,
  onRemove: nothing,
  onBlock: nothing,
  onReport: jest.fn(),
  onOffer: nothing,
  onCopy: nothing,
  ...over,
});

it("shows German tabs, and still reports the tab by its own id", () => {
  const p = partners();
  const r = renderWithTheme(<TogetherPartnersPresenter {...p} />);
  fireEvent.press(r.getByLabelText("Hinzufügen"));
  expect(p.onTab).toHaveBeenLastCalledWith("Add");
  r.rerender(<TogetherPartnersPresenter {...p} tab="Add" />);
  fireEvent.press(r.getByLabelText("Partner"));
  expect(p.onTab).toHaveBeenLastCalledWith("Partners");
});

it("offers the reasons to report in German, and sends the server's own word", () => {
  const p = partners({
    reporting: true,
    selected: { userId: "mia", displayName: "Mia Osei", avatarUrl: null },
  });
  const r = renderWithTheme(<TogetherPartnersPresenter {...p} />);
  expect(
    r.getByText("Vertraulich an das Persistence-Team melden"),
  ).toBeTruthy();
  fireEvent.press(r.getByText("Belästigung melden"));
  expect(p.onReport).toHaveBeenCalledWith("mia", "harassment");
});

it("joins a named host's session, or an unnamed one, in whole sentences", () => {
  const p = {
    connection: "local" as const,
    step: "ask" as const,
    onCancel: nothing,
  };
  const r = renderWithTheme(
    <TogetherJoiningPresenter {...p} hostName="Brad Evans" />,
  );
  expect(r.getByText("Brad muss dich noch hereinlassen")).toBeTruthy();
  r.rerender(<TogetherJoiningPresenter {...p} />);
  expect(r.getByText("Der Host muss dich noch hereinlassen")).toBeTruthy();
  act(() => setCurrentLanguage("en"));
  expect(r.getByText("Waiting for the host to let you in")).toBeTruthy();
});

it("counts sets and people in the leave sheet", () => {
  const p = {
    visible: true,
    role: "guest" as const,
    hostName: "Brad",
    onStay: nothing,
    onConfirm: nothing,
  };
  const r = renderWithTheme(
    <TogetherLeaveSheet
      {...p}
      others={["Brad"]}
      loggedSets={1}
      unsent={{ count: 1, names: ["Brad"] }}
    />,
  );
  expect(r.getByText("Session von Brad verlassen?")).toBeTruthy();
  expect(
    r.getByText(
      "Dein Workout läuft hier weiter, mit deinem 1 eingetragenen Satz. Brad trainiert weiter.",
    ),
  ).toBeTruthy();
  expect(
    r.getByText(
      "1 Satz ist noch nicht bei Brad angekommen. Wenn du jetzt gehst, wird er nicht gesendet.",
    ),
  ).toBeTruthy();
  r.rerender(
    <TogetherLeaveSheet
      {...p}
      hostName={undefined}
      others={["Brad", "Tom"]}
      loggedSets={0}
    />,
  );
  expect(r.getByText("Session des Hosts verlassen?")).toBeTruthy();
  expect(
    r.getByText(/^Dein Workout läuft hier weiter\. Brad und Tom/),
  ).toBeTruthy();
});

it("reviews a workout in German with a decimal comma and the saved English notes translated", () => {
  const review: TogetherWorkoutReview = {
    status: "stored_for_review",
    sharingActive: false,
    historySaved: false,
    sessionId: "s",
    executionId: "e",
    revision: 1,
    startedAt: 1,
    snapshotToken: "t",
    omissions: [omission("location"), "RPE"],
    plan: {
      name: "Push",
      exercises: [
        { planExerciseId: "p", exerciseId: "x", order: 0, targetSets: 1 },
      ],
    },
    execution: {
      exercises: [
        {
          planExerciseId: "p",
          skipped: false,
          sets: [{ setId: "a", reps: 100, weightKg: 22.5, completed: true }],
        },
      ],
    },
  };
  const r = renderWithTheme(
    <TogetherRecoveryPresenter
      name="Push"
      review={review}
      busy={false}
      available
      error=""
      exerciseNames={{ x: "Bench Press" }}
      onReview={nothing}
      onSave={nothing}
      onDone={nothing}
    />,
  );
  expect(r.getByText("1 abgeschlossener Satz · 2.250 kg")).toBeTruthy();
  expect(r.getByText("Satz 1 · 100 Wdh. · 22,5 kg")).toBeTruthy();
  expect(
    r.getByText(
      "Bleibt auf diesem Gerät: Angaben zum Ort des Workouts bleiben auf diesem Gerät.",
    ),
  ).toBeTruthy();
  expect(r.getByText("Bleibt auf diesem Gerät: RPE")).toBeTruthy();
  // The exercise keeps the name it was shared with.
  expect(r.getByText("Bench Press")).toBeTruthy();
});

it("explains who can join in German", () => {
  const onChange = jest.fn();
  const r = renderWithTheme(
    <TogetherAudienceOptions
      audience="friends"
      online
      onAudienceChange={onChange}
    />,
  );
  expect(r.getByText("Nur mit Code oder QR-Code")).toBeTruthy();
  expect(
    r.getByText("Nur in der Nähe. Wähle dafür „In der Nähe“."),
  ).toBeTruthy();
  fireEvent.press(r.getByText("Privat"));
  expect(onChange).toHaveBeenCalledWith("invite-only");
});

it("names the strip above the workout in German", () => {
  const r = renderWithTheme(
    <TogetherWorkoutRow
      members={[
        { userId: "me", name: "Brad" },
        { userId: "tom", name: "Tom" },
      ]}
      accountId="me"
      selectedId="me"
      status="Synchron"
      onSelect={nothing}
      onSettings={nothing}
      onInvite={nothing}
      onEnd={nothing}
    />,
  );
  expect(r.getByLabelText("Mein Workout zeigen")).toBeTruthy();
  expect(r.getByLabelText("Workout von Tom anzeigen")).toBeTruthy();
  expect(r.getByText("Einladen")).toBeTruthy();
  expect(r.getByText("Beenden")).toBeTruthy();
});

it("says in German why a message failed, from the English saved with it, and leaves the message alone", () => {
  const r = renderWithTheme(
    <ChatThreadPresenter
      backLabel="Nachrichten"
      onBack={nothing}
      action={null}
      role="coach"
      myId="me"
      items={
        [
          {
            message: {
              id: "f",
              channelId: "c",
              userId: "me",
              text: "See you Tuesday",
              createdAt: "2026-11-29T10:01:00.000Z",
              attachments: [],
            },
            status: "failed",
            outbox: { id: "f", error: refusedCopy("frozen") },
            read: false,
          },
        ] as never
      }
      isLoading={false}
      connectionNote={null}
      readOnlyNote={null}
      composer={{
        text: "",
        placeholder: "",
        link: null,
        imageUri: null,
        error: null,
        onChangeText: nothing,
        onAttach: nothing,
        onRemoveLink: nothing,
        onRemoveImage: nothing,
        onSend: nothing,
      }}
      onRetry={nothing}
      onDiscard={nothing}
      onOpenLink={nothing}
    />,
  );
  expect(r.getByText("See you Tuesday")).toBeTruthy();
  expect(
    r.getByText("Nicht gesendet. Diese Unterhaltung ist beendet."),
  ).toBeTruthy();
});
