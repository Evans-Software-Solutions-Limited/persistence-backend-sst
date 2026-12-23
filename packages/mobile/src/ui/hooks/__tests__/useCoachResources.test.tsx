import { setCurrentLanguage } from "@persistence/i18n";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import type { CoachResource } from "@/domain/models/coachResources";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import {
  COACH,
  setupCoachForms,
} from "@/ui/containers/__tests__/coachFormsTestKit";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import {
  useCoachResourceActions,
  useMarkResourceOpened,
} from "@/ui/hooks/useCoachResources";
import { useOpenResource } from "@/ui/containers/coachResources/useOpenResource";
import { useAuth } from "@/ui/hooks/useAuth";
import { settle } from "../../../../__tests__/settle";

const LINK: CoachResource = {
  id: "r1",
  kind: "link",
  title: "Technik",
  url: "https://a.de",
  mediaId: null,
  mime: null,
  bytes: null,
  revision: 1,
  archivedAt: null,
  createdAt: "2026-10-20T09:00:00.000Z",
  updatedAt: "2026-10-20T09:00:00.000Z",
};
const ROW = {
  assignmentId: "as-1",
  clientId: "c",
  resource: LINK,
  assignedAt: LINK.createdAt,
  openedAt: null,
};
const FILE = { size: 10 } as Blob;

async function setup(signedIn = true) {
  const h = setupCoachForms();
  h.api.coachResources = [{ ...LINK }];
  if (!signedIn) {
    h.adapters.auth = {
      getSession: async () => ok(null),
      onAuthStateChange: (cb: (s: null) => void) => {
        cb(null);
        return () => {};
      },
      getAccessToken: async () => null,
    } as unknown as Adapters["auth"];
  }
  const { result } = renderHook(
    () => ({
      session: useAuth().session,
      actions: useCoachResourceActions({ online: true }),
      markOpened: useMarkResourceOpened(),
      open: useOpenResource({ data: [], refresh: jest.fn() }),
    }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <AdapterProvider adapters={h.adapters}>{children}</AdapterProvider>
      ),
    },
  );
  await settle();
  if (signedIn)
    await waitFor(() => expect(result.current.session?.userId).toBe(COACH));
  return { ...h, result };
}

describe("coach resource actions", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("signed out: writes nothing, and says so in the current language", async () => {
    setCurrentLanguage("de");
    const { result, api, server } = await setup(false);
    const a = result.current.actions;
    const signedOut = "Abgemeldet";
    await act(async () => {
      const link = await a.addLink({ title: "A", url: "https://a.de" });
      const upload = await a.upload({
        title: "A",
        contentType: "image/jpeg",
        read: async () => FILE as never,
      });
      for (const r of [link, upload])
        expect(!r.ok && r.error.message).toBe(signedOut);
      for (const r of [await a.remove("c", ROW), await a.archive(LINK)])
        expect(!r.ok && r.message).toBe(signedOut);
      await a.assign("c", [LINK]);
      await a.assignMany(LINK, ["c"]);
      a.dismissRefused("c");
      await result.current.markOpened("as-1");
    });
    expect(api.resourceCalls).toEqual([]);
    expect(server.calls).toEqual([]);
  });

  it("queues a share when the connection drops mid-request", async () => {
    const { result, api, server } = await setup();
    api.resourceFailures.assign.push({ kind: "offline" }, { kind: "offline" });
    const a = result.current.actions;
    await act(async () => {
      expect(await a.assign("c", [LINK])).toEqual({ ok: true, queued: true });
      expect(await a.assignMany(LINK, ["d"])).toEqual({
        ok: true,
        queued: true,
      });
    });
    expect(server.calls.map((c) => c.body)).toEqual([
      expect.objectContaining({ clientIds: ["c"] }),
      expect.objectContaining({ clientIds: ["d"] }),
    ]);
  });

  it("uploads with a key of its own when none was kept", async () => {
    const { result, api } = await setup();
    await act(async () => {
      const r = await result.current.actions.upload({
        title: "A",
        contentType: "image/jpeg",
        read: async () => FILE as never,
      });
      expect(r.ok).toBe(true);
    });
    expect(api.resourceKeysSent).toEqual([expect.stringMatching(/^res-/)]);
  });

  it("ignores a tap on a resource that's no longer listed", async () => {
    const { result, server } = await setup();
    await act(async () => {
      await result.current.open("gone");
    });
    expect(server.calls).toEqual([]);
  });
});
