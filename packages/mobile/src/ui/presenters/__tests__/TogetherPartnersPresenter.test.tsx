import React from "react";
import { ScrollView, StyleSheet } from "react-native";
import { act, fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  TogetherPartnersPresenter,
  type TogetherPartnersPresenterProps,
} from "../TogetherPartnersPresenter";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";
const person = { userId: "mia", displayName: "Mia", avatarUrl: null };
const offer = {
  id: "offer",
  senderId: "mia",
  recipientId: "u",
  plan: { name: "Push", exercises: [] },
  createdAt: "2026-10-01",
  revoked: false,
};
function props(): TogetherPartnersPresenterProps {
  return {
    tab: "Partners",
    query: "",
    code: "",
    codeVisible: false,
    ownCode: null,
    busy: false,
    loading: false,
    available: true,
    error: "",
    notice: "",
    friends: [person],
    requests: [{ ...person, requestId: "request" }],
    results: [],
    offers: [offer],
    reporting: false,
    onReporting: jest.fn(),
    selected: null,
    selectedOffer: null,
    discoverable: false,
    onTab: jest.fn(),
    onQuery: jest.fn(),
    onCode: jest.fn(),
    onResolve: jest.fn(),
    onShowCode: jest.fn(),
    onCloseCode: jest.fn(),
    onNewCode: jest.fn(),
    onCopyCode: jest.fn(),
    onShareCode: jest.fn(),
    onScan: jest.fn(),
    onSearch: jest.fn(),
    onRefresh: jest.fn(),
    onBack: jest.fn(),
    onSelect: jest.fn(),
    onRequest: jest.fn(),
    onDecide: jest.fn(),
    onRemove: jest.fn(),
    onBlock: jest.fn(),
    onReport: jest.fn(),
    onDiscoverable: jest.fn(),
    onOffer: jest.fn(),
    onCopy: jest.fn(),
  };
}
it("uses deliberate request decisions and actual partner profile actions", () => {
  const p = props();
  const r = renderWithTheme(<TogetherPartnersPresenter {...p} />);
  fireEvent.press(r.getByText("Accept"));
  fireEvent.press(r.getByText("No"));
  expect(p.onDecide).toHaveBeenNthCalledWith(1, "request", "accept");
  expect(p.onDecide).toHaveBeenNthCalledWith(2, "request", "reject");
  fireEvent.press(r.getByLabelText("View Mia"));
  expect(p.onSelect).toHaveBeenCalledWith(person);
  fireEvent.press(r.getByText("Review Push"));
  expect(p.onOffer).toHaveBeenCalledWith(offer);
  fireEvent.press(r.getByLabelText("Go back"));
  void act(() =>
    r.UNSAFE_getByType(ScrollView).props.refreshControl.props.onRefresh(),
  );
  expect(p.onRefresh).toHaveBeenCalled();
  expect(r.queryByText("Refresh")).toBeNull();
  fireEvent.press(r.getByLabelText("My code and QR"));
  expect(p.onShowCode).toHaveBeenCalled();
  fireEvent(
    r.getByLabelText("Let people find me by name"),
    "valueChange",
    true,
  );
  expect(p.onDiscoverable).toHaveBeenCalledWith(true);
  r.rerender(<TogetherPartnersPresenter {...p} selected={person} />);
  fireEvent.press(r.getByText("Remove partner"));
  fireEvent.press(r.getByText("Block Mia"));
  fireEvent.press(r.getByText("Report"));
  expect(p.onReporting).toHaveBeenCalledWith(true);
  r.rerender(<TogetherPartnersPresenter {...p} selected={person} reporting />);
  fireEvent.press(r.getByText("Report spam"));
  fireEvent.press(r.getByText("Cancel report"));
  fireEvent.press(r.getByText("Done"));
  expect(p.onRemove).toHaveBeenCalledWith("mia");
  expect(p.onBlock).toHaveBeenCalledWith("mia");
  expect(p.onReport).toHaveBeenCalledWith("mia", "spam");
  expect(p.onSelect).toHaveBeenLastCalledWith(null);
});
it("has no actionable fake rows, distinguishes outgoing invitations and disables unknown preference", () => {
  const p = props();
  const r = renderWithTheme(
    <TogetherPartnersPresenter
      {...p}
      friends={[]}
      requests={[{ ...person, outgoing: true, requestId: "sent" }]}
      discoverable={null}
      available={false}
      error="Offline"
      notice="On this device"
      loading
    />,
  );
  expect(r.queryByText("Accept")).toBeNull();
  expect(r.getByText("Invitation sent")).toBeTruthy();
  expect(r.getByLabelText("Let people find me by name").props.disabled).toBe(
    true,
  );
  fireEvent.press(r.getByLabelText("My code and QR"));
  expect(p.onShowCode).not.toHaveBeenCalled();
  r.rerender(<TogetherPartnersPresenter {...p} friends={[]} loading={false} />);
  expect(r.getByText(/No training partners yet/)).toBeTruthy();
});
it("name and code search remain separate from the deliberate invitation", () => {
  const p = props();
  const r = renderWithTheme(
    <TogetherPartnersPresenter
      {...p}
      tab="Add"
      query="Mia"
      code={"a".repeat(32)}
      results={[{ ...person, avatarUrl: "https://example.com/avatar.png" }]}
    />,
  );
  fireEvent.changeText(r.getByLabelText("Find by name"), "Tom");
  fireEvent(r.getByLabelText("Find by name"), "submitEditing");
  fireEvent.changeText(r.getByLabelText("Partner code"), "b".repeat(32));
  fireEvent.press(r.getByText("Find by code"));
  fireEvent.press(r.getByText("Scan QR"));
  expect(p.onRequest).not.toHaveBeenCalled();
  fireEvent.press(r.getByText("Invite as training partner"));
  expect(p.onRequest).toHaveBeenCalledWith("mia");
  expect(p.onQuery).toHaveBeenCalledWith("Tom");
  expect(p.onSearch).toHaveBeenCalled();
  expect(p.onResolve).toHaveBeenCalled();
  expect(p.onScan).toHaveBeenCalled();
});
it("reviews authorized plan and own code in separate sheets", () => {
  const p = props();
  const r = renderWithTheme(
    <TogetherPartnersPresenter
      {...p}
      selectedOffer={offer}
      codeVisible
      ownCode={{ code: "a".repeat(32), expiresAt: "2026-10-12T00:00:00Z" }}
    />,
  );
  fireEvent.press(r.getByText("Save my own copy"));
  fireEvent.press(r.getByText("New code"));
  fireEvent.press(r.getByText("Copy my code"));
  fireEvent.press(r.getByText("Share"));
  expect(p.onCopy).toHaveBeenCalledWith("offer");
  expect(p.onNewCode).toHaveBeenCalled();
  expect(p.onCopyCode).toHaveBeenCalled();
  expect(p.onShareCode).toHaveBeenCalled();
  r.UNSAFE_getAllByType(BottomSheet).forEach((s) => s.props.onClose());
  expect(p.onCloseCode).toHaveBeenCalled();
  expect(p.onOffer).toHaveBeenCalledWith(null);
});
it("closing a person's sheet clears them, but its late close never clears the next person", () => {
  const p = props();
  const stranger = { userId: "ana", displayName: "Ana", avatarUrl: null };
  const show = (selected: typeof person | null) => (
    <TogetherPartnersPresenter {...p} selected={selected} />
  );
  const r = renderWithTheme(show(null));
  for (const [first, next] of [
    [person, stranger],
    [stranger, person],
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
    r.rerender(show(next!));
    held();
    expect(p.onSelect).not.toHaveBeenCalled();
    open()();
    expect(p.onSelect).toHaveBeenCalledTimes(1);
    jest.mocked(p.onSelect).mockClear();
  }
});
it("names anonymous profiles honestly without calling them friends", () => {
  const p = props();
  const r = renderWithTheme(
    <TogetherPartnersPresenter
      {...p}
      tab="Add"
      friends={[]}
      results={[{ userId: "unknown", displayName: null, avatarUrl: null }]}
    />,
  );
  expect(r.getByText("Training partner")).toBeTruthy();
  expect(r.queryByText(/unknown/)).toBeNull();
  expect(r.getByText("Name and photo only")).toBeTruthy();
});

it("keeps the header fixed and all five drawers outside the scrolling list, with code actions pinned", () => {
  const r = renderWithTheme(
    <TogetherPartnersPresenter
      {...props()}
      codeVisible
      ownCode={{ code: "a".repeat(32), expiresAt: "2026-10-12" }}
    />,
  );
  const scroll = r.UNSAFE_getByType(ScrollView);
  expect(
    scroll.findAllByProps({ testID: "together-partners-header" }),
  ).toHaveLength(0);
  const sheets = r.UNSAFE_getAllByType(BottomSheet);
  expect(sheets).toHaveLength(5);
  for (const sheet of sheets) {
    let parent = sheet.parent;
    while (parent) {
      expect(parent).not.toBe(scroll);
      parent = parent.parent;
    }
  }
  const codeSheet = sheets.find((sheet) => sheet.props.title === "Your code")!;
  expect(codeSheet.props.footer).toBeTruthy();
  expect(
    StyleSheet.flatten(r.getByTestId("together-partners-root").props.style),
  ).toEqual(expect.objectContaining({ flex: 1 }));
});
it("keeps an accepted outgoing partner labelled as a partner and omits the embedded profile tile", () => {
  const p = props();
  const r = renderWithTheme(
    <TogetherPartnersPresenter
      {...p}
      embedded
      friends={[{ ...person, outgoing: true }]}
      requests={[]}
      onEditProfile={jest.fn()}
      ownName="Brad"
      loading
    />,
  );
  expect(r.queryByText("Invitation sent")).toBeNull();
  expect(r.getByText("Training partner")).toBeTruthy();
  expect(r.queryByText("Edit my profile")).toBeNull();
  expect(r.getByText("My QR")).toBeTruthy();
  expect(
    r.UNSAFE_getByType(ScrollView).props.refreshControl.props.refreshing,
  ).toBe(false);
  r.rerender(<TogetherPartnersPresenter {...p} refreshing />);
  expect(
    r.UNSAFE_getByType(ScrollView).props.refreshControl.props.refreshing,
  ).toBe(true);
});

it("renders partner photos with expo-image at the same size and shape (PER-163)", () => {
  const withPhoto = { ...person, avatarUrl: "https://cdn.example/mia.jpg" };
  const p = { ...props(), friends: [withPhoto], selected: withPhoto };
  const r = renderWithTheme(<TogetherPartnersPresenter {...p} />);
  // The expo-image mock forwards its props onto a View (testID "image").
  const photos = r.getAllByTestId("image");
  const row = photos.find((i) => i.props.style?.width === 44);
  expect(row?.props).toMatchObject({
    source: { uri: "https://cdn.example/mia.jpg" },
    style: { width: 44, height: 44, borderRadius: 22 },
    contentFit: "cover",
    cachePolicy: "memory-disk",
    accessibilityLabel: "Mia",
  });
  // A partner's sheet (PER-254, canvas S5); then somebody who isn't one yet.
  expect(photos.find((i) => i.props.style?.width === 52)?.props).toMatchObject({
    source: { uri: "https://cdn.example/mia.jpg" },
    contentFit: "cover",
    cachePolicy: "memory-disk",
  });
  r.rerender(<TogetherPartnersPresenter {...p} friends={[]} />);
  const sheet = r
    .getAllByTestId("image")
    .find((i) => i.props.style?.width === 72);
  expect(sheet?.props).toMatchObject({
    source: { uri: "https://cdn.example/mia.jpg" },
    style: { width: 72, height: 72, borderRadius: 36, alignSelf: "center" },
    contentFit: "cover",
    cachePolicy: "memory-disk",
    accessibilityLabel: "Mia",
  });
});
it("shows the QR with Copy and Share but never the raw partner code", () => {
  const code = "ABCDEFGHIJKLMNOPQRSTUVWXYZ012345";
  const r = renderWithTheme(
    <TogetherPartnersPresenter
      {...props()}
      codeVisible
      ownCode={{ code, expiresAt: "2026-10-12T00:00:00Z" }}
      qr={<React.Fragment />}
    />,
  );
  expect(r.queryByText(code)).toBeNull();
  expect(r.queryByText(new RegExp(code.slice(0, 8)))).toBeNull();
  expect(r.getByText("Copy my code")).toBeTruthy();
  expect(r.getByText("Share")).toBeTruthy();
});
it("opens the QR scanner in its own sheet, not inline in the scrolling list", () => {
  const p = { ...props(), onCancelScan: jest.fn() };
  const camera = <React.Fragment key="camera" />;
  const closed = renderWithTheme(
    <TogetherPartnersPresenter {...p} tab="Add" />,
  );
  const hidden = closed
    .UNSAFE_getAllByType(BottomSheet)
    .find((sheet) => sheet.props.testID === "together-partner-scan-sheet")!;
  expect(hidden.props.visible).toBe(false);
  closed.unmount();
  const r = renderWithTheme(
    <TogetherPartnersPresenter {...p} tab="Add" scanner={camera} />,
  );
  const sheet = r
    .UNSAFE_getAllByType(BottomSheet)
    .find((s) => s.props.testID === "together-partner-scan-sheet")!;
  expect(sheet.props.visible).toBe(true);
  expect(sheet.props.children).toBe(camera);
  const scroll = r.UNSAFE_getByType(ScrollView);
  let parent = sheet.parent;
  while (parent) {
    expect(parent).not.toBe(scroll);
    parent = parent.parent;
  }
  sheet.props.onClose();
  expect(p.onCancelScan).toHaveBeenCalled();
});

it("offers a partner's one-phone choices, and only the server's rows (PER-254)", () => {
  const p = props();
  const onePhone = {
    muted: null,
    numbers: {
      person,
      allowed: false,
      allowedSince: null,
      sharesWithMe: false,
    },
    busy: false,
    onMute: jest.fn(),
    onNumbers: jest.fn(),
  };
  const r = renderWithTheme(
    <TogetherPartnersPresenter {...p} selected={person} />,
  );
  expect(r.queryByText("Mute workouts from Mia")).toBeNull();
  r.rerender(
    <TogetherPartnersPresenter {...p} selected={person} onePhone={onePhone} />,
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
      selected={person}
      onePhone={{
        ...onePhone,
        muted: { person, mutedSince: "2026-12-09T12:00:00Z" },
        notice: "Nope",
      }}
    />,
  );
  expect(r.getByText("Muted 9 Dec")).toBeTruthy();
  expect(r.getByText("Nope")).toBeTruthy();
  fireEvent.press(r.getByText("Unmute"));
  expect(onePhone.onMute).toHaveBeenLastCalledWith(false);
});
