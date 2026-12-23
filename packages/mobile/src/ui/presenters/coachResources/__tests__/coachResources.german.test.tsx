import { setCurrentLanguage } from "@persistence/i18n";
import { act } from "@testing-library/react-native";
import type { ReactElement } from "react";
import type {
  AthleteResource,
  CoachResource,
} from "@/domain/models/coachResources";
import {
  leftInEnglish,
  textsOn,
} from "@/ui/presenters/coachForms/__tests__/leftInEnglish";
import { AddResourcesSheetPresenter } from "../AddResourcesSheetPresenter";
import { ClientResourcesTabPresenter } from "../ClientResourcesTabPresenter";
import { CoachTabResources } from "../CoachTabResources";
import {
  LinkResourceSheetPresenter,
  NameResourceSheetPresenter,
} from "../ResourceFormSheets";
import {
  ResourcesLibraryPresenter,
  ShareResourceSheetPresenter,
} from "../ResourcesLibraryPresenter";
import { OpenedPill, ResourceRow } from "../resourceKit";
import { renderWithTheme } from "../../../../../__tests__/test-utils";

const noop = () => {};
const LINK: CoachResource = {
  id: "r",
  kind: "link",
  title: "Technik",
  url: "https://www.studio.de/a",
  mediaId: null,
  mime: null,
  bytes: null,
  revision: 1,
  archivedAt: null,
  createdAt: "2026-10-20T10:00:00",
  updatedAt: "2026-10-20T10:00:00",
};
const MINE: AthleteResource = {
  assignmentId: "a",
  resourceId: "r",
  kind: "file",
  title: "Technik",
  url: null,
  urlExpiresAt: null,
  mime: "application/pdf",
  bytes: 1,
  coach: { id: "c", name: "Ellie", avatarUrl: null },
  assignedAt: "2026-10-20T10:00:00",
  openedAt: null,
};

/** Mounts in English, switches to German, and checks nothing stays English. */
function german(ui: ReactElement) {
  const view = renderWithTheme(ui);
  expect(leftInEnglish(view.toJSON() as never)).not.toEqual([]);
  act(() => setCurrentLanguage("de"));
  const check = () => expect(leftInEnglish(view.toJSON() as never)).toEqual([]);
  check();
  return { ...view, check, texts: () => textsOn(view.toJSON() as never) };
}

describe("coach resources screens in German", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("shows the library, its filters and a share", () => {
    const library = (rows: CoachResource[] | null, query = "") => (
      <ResourcesLibraryPresenter
        rows={rows}
        counts={{ all: 3, file: 2, link: 1 }}
        filter="all"
        onFilter={noop}
        query={query}
        onQuery={noop}
        offline
        notice={null}
        onDismissNotice={noop}
        isRefreshing={false}
        onRefresh={noop}
        onUpload={noop}
        onLink={noop}
        onRow={noop}
        sharedWith={() => null}
      />
    );
    const view = german(library([LINK]));
    expect(view.getByLabelText("Dateien, 2")).toBeTruthy();
    expect(view.getByText("Links")).toBeTruthy();
    expect(view.texts().join("|")).toContain(
      "Link · studio.de · hinzugefügt am 20. Okt.",
    );
    for (const next of [library([]), library([], "x"), library(null)]) {
      view.rerender(next);
      view.check();
    }

    const share = (picked: string[], busy = false) => (
      <ShareResourceSheetPresenter
        visible
        onClose={noop}
        title="Technik"
        clients={[]}
        query=""
        onQuery={noop}
        picked={picked}
        onToggle={noop}
        busy={busy}
        error={null}
        onShare={noop}
      />
    );
    for (const [ui, button] of [
      [share([]), "Teilen"],
      [share(["a"]), "Mit 1 Kunden teilen"],
      [share(["a", "b"]), "Mit 2 Kunden teilen"],
      [share(["a"], true), "Wird geteilt …"],
    ] as const) {
      view.rerender(ui);
      view.check();
      expect(view.getByText(button)).toBeTruthy();
    }
  });

  it("shows a client's resources and the add sheet", () => {
    const tab = (openCount: number | null, rows = true) => (
      <ClientResourcesTabPresenter
        firstName="Sam"
        rows={
          rows
            ? [
                {
                  assignmentId: "a",
                  clientId: "c",
                  resource: LINK,
                  assignedAt: "2026-10-20T10:00:00",
                  openedAt: openCount === null ? null : "2026-10-21T10:00:00",
                  openCount: openCount ?? 0,
                },
              ]
            : []
        }
        offline
        refused
        notice={null}
        onAdd={noop}
        onRow={noop}
        onDismissRefused={noop}
        onDismissNotice={noop}
      />
    );
    const view = german(tab(null));
    expect(view.getByText("Link · geteilt am 20. Okt.")).toBeTruthy();
    expect(view.getByText("Nicht geöffnet")).toBeTruthy();
    expect(view.texts().join("|")).toContain("Einstellungen für Sam");
    view.rerender(tab(3));
    view.check();
    expect(view.getByText("3-mal geöffnet")).toBeTruthy();
    view.rerender(tab(1, false));
    view.check();
    expect(view.texts().join("|")).toContain("Noch nichts für Sam geteilt.");

    const sheet = (selected: string[], libraryCount: number, query = "") => (
      <AddResourcesSheetPresenter
        visible
        onClose={noop}
        firstName="Sam"
        candidates={[]}
        libraryCount={libraryCount}
        query={query}
        onQuery={noop}
        selected={selected}
        onToggle={noop}
        busy={false}
        offline
        error={null}
        onUpload={noop}
        onLink={noop}
        onAdd={noop}
      />
    );
    view.rerender(sheet([], 0));
    view.check();
    expect(view.getByText("Material für Sam hinzufügen")).toBeTruthy();
    view.rerender(sheet(["a", "b"], 3));
    view.check();
    expect(view.getByText("2 hinzufügen")).toBeTruthy();
    expect(
      view.getByText("Für Sam ist schon alles aus deiner Bibliothek geteilt."),
    ).toBeTruthy();
    view.rerender(sheet([], 3, "zzz"));
    view.check();
  });

  it("shows the link and name sheets, idle and busy", () => {
    const link = (busy: boolean) => (
      <LinkResourceSheetPresenter
        visible
        onClose={noop}
        values={{ title: "", url: "" }}
        errors={{}}
        onChange={noop}
        onSave={noop}
        busy={busy}
        offline
        error={null}
        hint=""
      />
    );
    const name = (busy: boolean) => (
      <NameResourceSheetPresenter
        visible
        onClose={noop}
        values={{ title: "" }}
        errors={{}}
        onChange={noop}
        onSave={noop}
        busy={busy}
        error={null}
        hint=""
      />
    );
    const view = german(link(false));
    for (const ui of [link(true), name(false), name(true)]) {
      view.rerender(ui);
      view.check();
    }
    expect(view.getByText("Wird hochgeladen …")).toBeTruthy();
  });

  it("shows the athlete what their coach shared", () => {
    const rows = (all: AthleteResource[] | null) => (
      <CoachTabResources firstName="Ellie" rows={all} onOpen={noop} />
    );
    const view = german(
      rows([MINE, { ...MINE, assignmentId: "b", openedAt: "2026-10-21" }]),
    );
    const labels = view.texts().join("|");
    expect(labels).toContain("neu");
    expect(labels).toContain("geöffnet");
    view.rerender(rows([]));
    view.check();
    view.rerender(rows(null));
    view.check();
  });

  it("a row with nothing to press isn't a button, and the pill has its own words", () => {
    const view = renderWithTheme(
      <>
        <ResourceRow
          kind="link"
          mime={null}
          title="A"
          subtitle="B"
          detail="C"
        />
        <OpenedPill opened />
        <OpenedPill opened={false} />
      </>,
    );
    expect(view.getByText("C")).toBeTruthy();
    expect(view.queryByRole("button")).toBeNull();
    expect(view.getByText("Not opened")).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    expect(view.getByText("Geöffnet")).toBeTruthy();
    expect(view.getByText("Nicht geöffnet")).toBeTruthy();
  });
});
