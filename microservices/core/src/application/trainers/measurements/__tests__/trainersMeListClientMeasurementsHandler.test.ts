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
vi.mock("../../../repositories/measurementRepository", () => ({
  MeasurementRepository: vi.fn(function () {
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
    `http://localhost/trainers/me/clients/${clientId}/measurements${query}`,
    { method: "GET", headers },
  );
}

describe("trainersMeListClientMeasurementsHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    areaSharedMock.mockResolvedValue(true);
    (assertTrainerCanActForClient as any).mockResolvedValue({ allowed: true });
    repoList.mockResolvedValue([{ id: "x-1" }]);
    auditClientDataReadMock.mockResolvedValue(undefined);
  });

  it("requires auth", async () => {
    const { trainersMeListClientMeasurementsHandler } =
      await import("../trainersMeListClientMeasurementsHandler");
    const res = await trainersMeListClientMeasurementsHandler.handle(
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
    const { trainersMeListClientMeasurementsHandler } =
      await import("../trainersMeListClientMeasurementsHandler");
    const res = await trainersMeListClientMeasurementsHandler.handle(
      get("client-1"),
    );
    expect(res.status).toBe(403);
    expect(((await res.json()) as any).code).toBe("not_your_client");
    expect(repoList).not.toHaveBeenCalled();
  });

  it("200 returns the client's measurements", async () => {
    const { trainersMeListClientMeasurementsHandler } =
      await import("../trainersMeListClientMeasurementsHandler");
    const res = await trainersMeListClientMeasurementsHandler.handle(
      get("client-1"),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data).toEqual([{ id: "x-1" }]);
    expect(repoList).toHaveBeenCalledWith("client-1", 20, 0);
  });

  it("logs a coach read-audit row (category=measurements) after the gate passes", async () => {
    const { trainersMeListClientMeasurementsHandler } =
      await import("../trainersMeListClientMeasurementsHandler");
    const res = await trainersMeListClientMeasurementsHandler.handle(
      get("client-1"),
    );
    expect(res.status).toBe(200);
    expect(auditClientDataReadMock).toHaveBeenCalledWith({
      trainerId: "trainer-id",
      clientId: "client-1",
      dataCategory: "measurements",
      route: "/trainers/me/clients/:clientId/measurements",
    });
  });

  it("still returns 200 with the client's measurements if the read-audit write throws", async () => {
    auditClientDataReadMock.mockRejectedValue(new Error("audit db down"));
    const { trainersMeListClientMeasurementsHandler } =
      await import("../trainersMeListClientMeasurementsHandler");
    const res = await trainersMeListClientMeasurementsHandler.handle(
      get("client-1"),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data).toEqual([{ id: "x-1" }]);
  });

  it("PER-212: 403 not_shared when the client doesn't share this area; nothing read or audited", async () => {
    areaSharedMock.mockResolvedValue(false);
    const { trainersMeListClientMeasurementsHandler } =
      await import("../trainersMeListClientMeasurementsHandler");
    const res = await trainersMeListClientMeasurementsHandler.handle(
      get("client-1"),
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      code: "not_shared",
      area: "body",
      message: "Not shared",
    });
    expect(areaSharedMock).toHaveBeenCalledWith(
      "trainer-id",
      "client-1",
      "body",
    );
    expect(repoList).not.toHaveBeenCalled();
    expect(auditClientDataReadMock).not.toHaveBeenCalled();
  });
});
