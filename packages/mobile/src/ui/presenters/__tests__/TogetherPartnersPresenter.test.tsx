import React from "react";
import { ScrollView, StyleSheet } from "react-native";
import { act, fireEvent } from "@testing-library/react-native";
import {
  rawTextOutsideText,
  renderWithTheme,
} from "../../../../__tests__/test-utils";
import {
  TogetherPartnersPresenter,
  type TogetherPartnersPresenterProps,
} from "../TogetherPartnersPresenter";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";

const mia = { userId: "mia", displayName: "Mia Osei", avatarUrl: null };
const kemi = {
  userId: "kemi",
  displayName: "Kemi Obi",
  avatarUrl: null,
  requestId: "in",
};
const alex = {
  userId: "alex",
  displayName: "Alex Morgan",
  avatarUrl: null,
  requestId: "out",
  outgoing: true,
};
const offer = {
  id: "offer",
  senderId: "mia",
  recipientId: "u",
  plan: { name: "Push", exercises: [] },
  createdAt: "2026-10-01",
  revoked: false,
};
function props(
  over: Partial<TogetherPartnersPresenterProps> = {},
): TogetherPartnersPresenterProps {
  return {
    tab: "Partners",
    onTab: jest.fn(),
    onCancelScan: jest.fn(),
    codeReady: false,
    codeOffered: true,
    onRetryCode: jest.fn(),
    onCopyLink: jest.fn(),
    onShareLink: jest.fn(),
    onScan: jest.fn(),
    finding: false,
    onFinding: jest.fn(),
    code: "",
    onCode: jest.fn(),
    codeValid: false,
    onResolve: jest.fn(),
    query: "",
    onQuery: jest.fn(),
    onSearch: jest.fn(),
    busy: false,
    loading: false,
    available: true,
    error: "",
    notice: "",
    friends: [mia],
    requests: [kemi, alex],
    results: [],
    offers: [offer],
    reporting: false,
    onReporting: jest.fn(),
    selected: null,
    selectedOffer: null,
    onRefresh: jest.fn(),
    onBack: jest.fn(),
    onSelect: jest.fn(),
    onRequest: jest.fn(),
    onDecide: jest.fn(),
    onRemove: jest.fn(),
    onBlock: jest.fn(),
    onReport: jest.fn(),
    onOffer: jest.fn(),
    onCopy: jest.fn(),
    ...over,
  };
}
const render = (p: TogetherPartnersPresenterProps) =>
  renderWithTheme(<TogetherPartnersPresenter {...p} />);

it("answers an invitation, opens options for a partner, and reviews a shared plan (G2)", () => {
  const p = props();
  const r = render(p);
  expect(r.getByText(/^Wants to be a partner\s+1$/)).toBeTruthy();
  fireEvent.press(r.getByLabelText("Accept Kemi Obi"));
  fireEvent.press(r.getByLabelText("Decline Kemi Obi"));
  expect(p.onDecide).toHaveBeenNthCalledWith(1, "in", "accept");
  expect(p.onDecide).toHaveBeenNthCalledWith(2, "in", "reject");
  fireEvent.press(r.getByLabelText("View Kemi Obi"));
  expect(p.onSelect).toHaveBeenLastCalledWith(kemi);

  // Somebody you invited waits with your partners.
  expect(r.getByText(/^Partners\s+2$/)).toBeTruthy();
  expect(r.getByText("Invitation sent")).toBeTruthy();
  fireEvent.press(r.getByLabelText("Options for Mia Osei"));
  expect(p.onSelect).toHaveBeenLastCalledWith(mia);
  fireEvent.press(r.getByLabelText("Review Push"));
  expect(p.onOffer).toHaveBeenCalledWith(offer);

  fireEvent.press(r.getByLabelText("Add"));
  expect(p.onTab).toHaveBeenCalledWith("Add");
  fireEvent.press(r.getByLabelText("Go back"));
  expect(p.onBack).toHaveBeenCalled();
  void act(() =>
    r.UNSAFE_getByType(ScrollView).props.refreshControl.props.onRefresh(),
  );
  expect(p.onRefresh).toHaveBeenCalled();
  expect(rawTextOutsideText(r)).toEqual([]);
});

it("shows the P loader on a first load, and keeps the list during a refresh", () => {
  const first = render(props({ friends: [], requests: [], loading: true }));
  expect(first.getByLabelText("Loading training partners")).toBeTruthy();
  expect(first.queryByText("No training partners yet.")).toBeNull();
  first.unmount();
  const again = render(props({ loading: true, refreshing: true }));
  expect(again.queryByLabelText("Loading training partners")).toBeNull();
  expect(again.getByText("Mia Osei")).toBeTruthy();
  again.unmount();
  const none = render(props({ friends: [], requests: [], offers: [] }));
  expect(none.getByText("No training partners yet.")).toBeTruthy();
  expect(none.queryByText(/Wants to be a partner/)).toBeNull();
  expect(none.queryByText(/Shared workout plans/)).toBeNull();
});

it("removes, blocks and reports from the partner sheet (G3)", () => {
  const p = props({ selected: mia });
  const r = render(p);
  fireEvent.press(r.getByText("Remove partner"));
  expect(p.onRemove).toHaveBeenCalledWith("mia");
  fireEvent.press(r.getByText("Block Mia"));
  expect(p.onBlock).toHaveBeenCalledWith("mia");
  fireEvent.press(r.getByText("Report"));
  expect(p.onReporting).toHaveBeenCalledWith(true);
  expect(rawTextOutsideText(r)).toEqual([]);

  r.rerender(<TogetherPartnersPresenter {...p} reporting />);
  expect(r.queryByText("Block Mia")).toBeNull();
  fireEvent.press(r.getByText("Report spam"));
  expect(p.onReport).toHaveBeenCalledWith("mia", "spam");
  fireEvent.press(r.getByText("Cancel report"));
  expect(p.onReporting).toHaveBeenLastCalledWith(false);
  fireEvent.press(r.getByText("Done"));
  expect(p.onSelect).toHaveBeenCalledWith(null);
});

it("closing a person's sheet clears them, but its late close never clears the next person", () => {
  const p = props();
  const show = (selected: typeof mia | null) => (
    <TogetherPartnersPresenter {...p} selected={selected} />
  );
  const r = renderWithTheme(show(null));
  for (const [first, next] of [
    [mia, kemi],
    [kemi, mia],
  ]) {
    r.rerender(show(first!));
    const open = () =>
      r
        .UNSAFE_getAllByType(BottomSheet)
        .find((sheet) => sheet.props.visible as boolean)!.props
        .onClose as () => void;
    const held = open();
    held();
    expect(p.onSelect).toHaveBeenCalledTimes(1);
    expect(p.onSelect).toHaveBeenCalledWith(null);
    jest.mocked(p.onSelect).mockClear();
    r.rerender(show(null));
    held();
    r.rerender(show(next!));
    held();
    expect(p.onSelect).not.toHaveBeenCalled();
    open()();
    expect(p.onSelect).toHaveBeenCalledTimes(1);
    jest.mocked(p.onSelect).mockClear();
  }
});
it.each([
  ["scan", "onCancelScan", { scanner: <React.Fragment key="camera" /> }],
  ["find", "onFinding", { finding: true }],
  ["shared plan", "onOffer", { selectedOffer: offer }],
] as const)(
  "the %s sheet hears its own close, and no late one",
  (_name, heard, opened) => {
    const p = props();
    const r = render({ ...p, ...opened });
    const held = r
      .UNSAFE_getAllByType(BottomSheet)
      .find((sheet) => sheet.props.visible as boolean)!.props
      .onClose as () => void;
    held();
    expect(p[heard]).toHaveBeenCalledTimes(1);
    r.rerender(<TogetherPartnersPresenter {...p} />);
    held();
    r.rerender(<TogetherPartnersPresenter {...p} {...opened} />);
    held();
    expect(p[heard]).toHaveBeenCalledTimes(1);
  },
);

it("offers no Remove for someone who isn't a partner, and is honest about a missing name", () => {
  const r = render(props({ selected: { ...kemi, displayName: null } }));
  expect(r.queryByText("Remove partner")).toBeNull();
  expect(r.getByText("Block")).toBeTruthy();
  expect(r.getByText(/has not added a display name yet/)).toBeTruthy();
});

it("shows your QR with Share and Copy link, and the two ways to find someone (G4)", () => {
  const p = props({
    tab: "Add",
    codeReady: true,
    qr: <React.Fragment key="qr" />,
  });
  const r = render(p);
  expect(
    r.getByText("They scan this with Persistence to add you."),
  ).toBeTruthy();
  fireEvent.press(r.getByText("Share"));
  fireEvent.press(r.getByText("Copy link"));
  fireEvent.press(r.getByText("Scan their QR"));
  fireEvent.press(r.getByText("Find by name"));
  expect(p.onShareLink).toHaveBeenCalledTimes(1);
  expect(p.onCopyLink).toHaveBeenCalledTimes(1);
  expect(p.onScan).toHaveBeenCalledTimes(1);
  expect(p.onFinding).toHaveBeenCalledWith(true);
  expect(rawTextOutsideText(r)).toEqual([]);
});

it("holds Share and Copy until the code is ready, and offers a retry when it failed", () => {
  const p = props({ tab: "Add", busy: true });
  const r = render(p);
  expect(r.getByLabelText("Preparing your code")).toBeTruthy();
  fireEvent.press(r.getByText("Share"));
  fireEvent.press(r.getByText("Copy link"));
  expect(p.onShareLink).not.toHaveBeenCalled();
  expect(p.onCopyLink).not.toHaveBeenCalled();
  r.rerender(<TogetherPartnersPresenter {...p} busy={false} error="Offline" />);
  expect(r.getByRole("alert")).toBeTruthy();
  fireEvent.press(r.getByText("Try again"));
  expect(p.onRetryCode).toHaveBeenCalledTimes(1);
});

it("searches by name or code in its sheet, apart from the deliberate invitation", () => {
  const tom = { userId: "tom", displayName: "Tom", avatarUrl: null };
  const p = props({
    tab: "Add",
    finding: true,
    query: "Tom",
    code: "a".repeat(32),
    codeValid: true,
    results: [tom, mia],
    notice: "Showing the first matches.",
  });
  const r = render(p);
  // Once, in the sheet: not again on the page behind it.
  expect(r.getAllByText("Showing the first matches.")).toHaveLength(1);
  fireEvent.changeText(r.getByPlaceholderText(/Search for/), "Tomas");
  fireEvent(r.getByPlaceholderText(/Search for/), "submitEditing");
  fireEvent.press(r.getByText("Search"));
  expect(p.onQuery).toHaveBeenCalledWith("Tomas");
  expect(p.onSearch).toHaveBeenCalledTimes(2);
  fireEvent.changeText(r.getByLabelText("Partner code"), "b");
  fireEvent.press(r.getByText("Find by code"));
  expect(p.onCode).toHaveBeenCalledWith("b");
  expect(p.onResolve).toHaveBeenCalledTimes(1);
  expect(p.onRequest).not.toHaveBeenCalled();
  expect(r.getByText("Name and photo only")).toBeTruthy();
  // Mia is already a partner.
  expect(r.queryByLabelText(/^Invite Mia/)).toBeNull();
  fireEvent.press(r.getByLabelText("Invite Tom as a training partner"));
  expect(p.onRequest).toHaveBeenCalledWith("tom");
});

it("names anonymous profiles honestly", () => {
  const r = render(
    props({
      tab: "Add",
      results: [{ userId: "unknown", displayName: null, avatarUrl: null }],
    }),
  );
  expect(r.getByText("Training partner")).toBeTruthy();
  expect(r.queryByText(/unknown/)).toBeNull();
});

it("disables every change while unavailable", () => {
  const p = props({ available: false, error: "Offline" });
  const r = render(p);
  fireEvent.press(r.getByLabelText("Accept Kemi Obi"));
  fireEvent.press(r.getByLabelText("Review Push"));
  expect(p.onDecide).not.toHaveBeenCalled();
  expect(p.onOffer).not.toHaveBeenCalled();
});

it("saves an authorised plan as your own copy", () => {
  const p = props({ selectedOffer: offer });
  const r = render(p);
  fireEvent.press(r.getByText("Save my own copy"));
  expect(p.onCopy).toHaveBeenCalledWith("offer");
});

it("keeps the tabs and all four sheets outside the scrolling list", () => {
  const camera = <React.Fragment key="camera" />;
  // All open: a hidden sheet's close is ignored.
  const p = props({
    tab: "Add",
    scanner: camera,
    finding: true,
    selected: mia,
    selectedOffer: offer,
  });
  const r = render(p);
  const scroll = r.UNSAFE_getByType(ScrollView);
  const sheets = r.UNSAFE_getAllByType(BottomSheet);
  expect(sheets).toHaveLength(4);
  for (const sheet of sheets) {
    let parent = sheet.parent;
    while (parent) {
      expect(parent).not.toBe(scroll);
      parent = parent.parent;
    }
  }
  const scan = sheets.find(
    (s) => s.props.testID === "together-partner-scan-sheet",
  )!;
  expect(scan.props.visible).toBe(true);
  expect(scan.props.children).toBe(camera);
  sheets.forEach((s) => s.props.onClose());
  expect(p.onCancelScan).toHaveBeenCalled();
  expect(p.onFinding).toHaveBeenCalledWith(false);
  expect(p.onSelect).toHaveBeenCalledWith(null);
  expect(p.onOffer).toHaveBeenCalledWith(null);
  expect(
    StyleSheet.flatten(r.getByTestId("together-partners-root").props.style),
  ).toEqual(expect.objectContaining({ flex: 1 }));
});

it("draws partner photos with expo-image (PER-163)", () => {
  const photo = { ...mia, avatarUrl: "https://cdn.example/mia.jpg" };
  const r = render(props({ friends: [photo], selected: photo }));
  const photos = r.getAllByTestId("image");
  for (const size of [36, 52])
    expect(
      photos.find((i) => i.props.style?.width === size)?.props,
    ).toMatchObject({
      source: { uri: "https://cdn.example/mia.jpg" },
      style: { width: size, height: size, borderRadius: size / 2 },
      contentFit: "cover",
      cachePolicy: "memory-disk",
      accessibilityLabel: "Mia Osei",
    });
});

it("offers a partner's one-phone choices, and only the server's rows (PER-254)", () => {
  const p = props();
  const onePhone = {
    muted: null,
    numbers: {
      person: mia,
      allowed: false,
      allowedSince: null,
      sharesWithMe: false,
    },
    busy: false,
    onMute: jest.fn(),
    onNumbers: jest.fn(),
  };
  const r = renderWithTheme(
    <TogetherPartnersPresenter {...p} selected={mia} />,
  );
  expect(r.queryByText("Mute workouts from Mia")).toBeNull();
  // Removing or blocking a partner also deletes what waits (canvas S5).
  expect(
    r.getByText("Also removes any workouts waiting between you."),
  ).toBeTruthy();
  expect(
    r.getByText("Takes effect now. Waiting workouts are deleted."),
  ).toBeTruthy();
  r.rerender(
    <TogetherPartnersPresenter {...p} selected={mia} onePhone={onePhone} />,
  );
  fireEvent.press(r.getByText("Mute workouts from Mia"));
  expect(onePhone.onMute).toHaveBeenCalledWith(true);
  const numbers = r.getByLabelText("Show my previous numbers");
  expect(numbers.props.accessibilityState.checked).toBe(false);
  fireEvent.press(numbers);
  expect(onePhone.onNumbers).toHaveBeenCalledWith(true);
  r.rerender(
    <TogetherPartnersPresenter
      {...p}
      selected={mia}
      onePhone={{
        ...onePhone,
        muted: { person: mia, mutedSince: "2026-12-09T12:00:00Z" },
        notice: "Nope",
      }}
    />,
  );
  expect(r.getByText("Muted 9 Dec")).toBeTruthy();
  expect(r.getByText("Nope")).toBeTruthy();
  fireEvent.press(r.getByText("Unmute"));
  expect(onePhone.onMute).toHaveBeenLastCalledWith(false);

  // Somebody who isn't a partner yet has neither row.
  r.rerender(
    <TogetherPartnersPresenter {...p} selected={kemi} onePhone={onePhone} />,
  );
  expect(r.queryByText(/^Mute workouts/)).toBeNull();
  expect(r.queryByLabelText("Show my previous numbers")).toBeNull();
  expect(r.getByText(/Ends shared access both ways/)).toBeTruthy();
});
