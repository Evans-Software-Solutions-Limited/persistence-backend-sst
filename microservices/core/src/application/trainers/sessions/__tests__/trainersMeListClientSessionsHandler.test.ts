/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@persistence/api-utils/auth/supabaseAuth", () => ({
  getAuthUser: vi.fn(async (authHeader: string | undefined) => {
    if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
    return {
      sub: "trainer-id",
      email: "t@x.com",
      email_verified: true,
      iat: 0,
      exp: 9999999999,
    };
  }),
  requireAuth: vi.fn((ctx: any) => {
    if (!ctx.user) {
      ctx.set.status = 401;
      return { message: "Unauthorized" };
    }
  }),
  getUser: vi.fn((ctx) => ctx.user || { sub: "trainer-id" }),
}));

vi.mock("../../../relationships/assertTrainerCanActForClient", () => ({
  assertTrainerCanActForClient: vi.fn(),
}));

const auditClientDataReadMock = vi.fn(async () => undefined);
// PER-212: the per-area check; the area is shared unless a test says not.
const areaSharedMock = vi.hoisted(() => vi.fn(async () => true));
vi.mock("../../../relationships/sharingAreas", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../../relationships/sharingAreas")
  >()),
  areaShared: areaSharedMock,
}));

vi.mock("../../../relationships/auditClientDataRead", () => ({
  auditClientDataRead: (...a: unknown[]) =>
    auditClientDataReadMock(...(a as [])),
}));

const repoList = vi.fn();
vi.mock("../../../repositories/sessionRepository", () => ({
  SessionRepository: vi.fn(function () {
    return { list: repoList };
  }),
}));

import { assertTrainerCanActForClient } from "../../../relationships/assertTrainerCanActForClient";

const auth = { authorization: "Bearer token" };

function get(
  clientId: string,
  query = "",
  headers: Record<string, string> = auth,
) {
  return new Request(
    `http://localhost/trainers/me/clients/${clientId}/sessions${query}`,
    { method: "GET", headers },
  );
}

describe("trainersMeListClientSessionsHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    areaSharedMock.mockResolvedValue(true);
    (assertTrainerCanActForClient as any).mockResolvedValue({ allowed: true });
    repoList.mockResolvedValue([{ id: "x-1" }]);
    auditClientDataReadMock.mockResolvedValue(undefined);
  });

  it("requires auth", async () => {
    const { trainersMeListClientSessionsHandler } =
      await import("../trainersMeListClientSessionsHandler");
    const res = await trainersMeListClientSessionsHandler.handle(
      get("client-1", "", {}),
    );
    expect(res.status).toBe(401);
  });

  it("403 when the verdict denies", async () => {
    (assertTrainerCanActForClient as any).mockResolvedValue({
      allowed: false,
      reason: "no_relationship",
      status: 403,
      body: { code: "not_your_client", message: "x" },
    });
    const { trainersMeListClientSessionsHandler } =
      await import("../trainersMeListClientSessionsHandler");
    const res = await trainersMeListClientSessionsHandler.handle(
      get("client-1"),
    );
    expect(res.status).toBe(403);
    expect(((await res.json()) as any).code).toBe("not_your_client");
    expect(repoList).not.toHaveBeenCalled();
  });

  it("200 returns the client's sessions", async () => {
    const { trainersMeListClientSessionsHandler } =
      await import("../trainersMeListClientSessionsHandler");
    const res = await trainersMeListClientSessionsHandler.handle(
      get("client-1"),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data).toEqual([{ id: "x-1" }]);
    expect(repoList).toHaveBeenCalledWith(
      "client-1",
      expect.objectContaining({ limit: 20, offset: 0 }),
    );
  });

  it("logs a coach read-audit row (category=sessions) after the verdict allows", async () => {
    const { trainersMeListClientSessionsHandler } =
      await import("../trainersMeListClientSessionsHandler");
    const res = await trainersMeListClientSessionsHandler.handle(
      get("client-1"),
    );
    expect(res.status).toBe(200);
    expect(auditClientDataReadMock).toHaveBeenCalledWith({
      trainerId: "trainer-id",
      clientId: "client-1",
      dataCategory: "sessions",
      route: "/trainers/me/clients/:clientId/sessions",
    });
  });

  it("still returns 200 with the client's sessions if the read-audit write throws", async () => {
    auditClientDataReadMock.mockRejectedValue(new Error("audit db down"));
    const { trainersMeListClientSessionsHandler } =
      await import("../trainersMeListClientSessionsHandler");
    const res = await trainersMeListClientSessionsHandler.handle(
      get("client-1"),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data).toEqual([{ id: "x-1" }]);
  });

  it("PER-212: 403 not_shared when the client doesn't share this area; nothing read or audited", async () => {
    areaSharedMock.mockResolvedValue(false);
    const { trainersMeListClientSessionsHandler } =
      await import("../trainersMeListClientSessionsHandler");
    const res = await trainersMeListClientSessionsHandler.handle(
      get("client-1"),
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      code: "not_shared",
      area: "workouts",
      message: "Not shared",
    });
    expect(areaSharedMock).toHaveBeenCalledWith(
      "trainer-id",
      "client-1",
      "workouts",
    );
    expect(repoList).not.toHaveBeenCalled();
    expect(auditClientDataReadMock).not.toHaveBeenCalled();
  });
});
