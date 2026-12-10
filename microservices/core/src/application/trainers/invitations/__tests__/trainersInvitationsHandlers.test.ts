/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = {
  isTrainer: vi.fn(),
  listPendingInvitations: vi.fn(),
  cancelInvitation: vi.fn(),
};

// The client-slot invite gate is unit-tested in trainerSeats.test.ts; mocked
// here only to prove the retired send route never reaches it.
const assertCanInvite = vi.fn(async () => {});
vi.mock("../../seats/trainerSeats", () => ({
  assertTrainerCanInvite: (...args: unknown[]) =>
    assertCanInvite(...(args as [])),
}));

vi.mock("@persistence/api-utils/auth/supabaseAuth", () => ({
  getAuthUser: vi.fn(async (authHeader: string | undefined) => {
    if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
    return {
      sub: "trainer-id",
      email: "t@example.com",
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

vi.mock("../../../repositories/trainerRepository", () => ({
  TrainerRepository: vi.fn().mockImplementation(function () {
    return mocks;
  }),
}));

const auth = {
  authorization: "Bearer token",
  "Content-Type": "application/json",
};

describe("trainersInvitationsListHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isTrainer.mockResolvedValue(true);
    mocks.listPendingInvitations.mockResolvedValue([{ id: "i1" }]);
  });

  it("requires auth", async () => {
    const { trainersInvitationsListHandler } =
      await import("../trainersInvitationsListHandler");
    const res = await trainersInvitationsListHandler.handle(
      new Request("http://localhost/trainers/me/invitations"),
    );
    expect(res.status).toBe(401);
  });

  it("403 for non-trainers", async () => {
    mocks.isTrainer.mockResolvedValue(false);
    const { trainersInvitationsListHandler } =
      await import("../trainersInvitationsListHandler");
    const res = await trainersInvitationsListHandler.handle(
      new Request("http://localhost/trainers/me/invitations", {
        headers: auth,
      }),
    );
    expect(res.status).toBe(403);
  });

  it("returns pending invitations", async () => {
    const { trainersInvitationsListHandler } =
      await import("../trainersInvitationsListHandler");
    const res = await trainersInvitationsListHandler.handle(
      new Request("http://localhost/trainers/me/invitations", {
        headers: auth,
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data).toEqual([{ id: "i1" }]);
  });
});

describe("trainersInvitationsCreateHandler (retired → 410 Gone)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isTrainer.mockResolvedValue(true);
  });

  function post(body: unknown, headers = auth) {
    return new Request("http://localhost/trainers/me/invitations", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
  }

  it("requires auth", async () => {
    const { trainersInvitationsCreateHandler } =
      await import("../trainersInvitationsCreateHandler");
    const res = await trainersInvitationsCreateHandler.handle(
      new Request("http://localhost/trainers/me/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientEmail: "a@b.io" }),
      }),
    );
    expect(res.status).toBe(401);
  });

  it("returns 410 with the stable retired body and touches no data", async () => {
    const {
      trainersInvitationsCreateHandler,
      INVITE_ROUTE_RETIRED_CODE,
      INVITE_ROUTE_RETIRED_MESSAGE,
    } = await import("../trainersInvitationsCreateHandler");
    const res = await trainersInvitationsCreateHandler.handle(
      post({ clientEmail: "a@b.io", relationshipReason: "strength" }),
    );
    expect(res.status).toBe(410);
    expect(await res.json()).toEqual({
      code: "invite_route_retired",
      message: INVITE_ROUTE_RETIRED_MESSAGE,
    });
    expect(INVITE_ROUTE_RETIRED_CODE).toBe("invite_route_retired");
    // No role check, no seat check, no lookup — nothing is read or written.
    expect(mocks.isTrainer).not.toHaveBeenCalled();
    expect(assertCanInvite).not.toHaveBeenCalled();
  });

  it("gives the same answer for any email, so it reveals nothing about accounts", async () => {
    const { trainersInvitationsCreateHandler } =
      await import("../trainersInvitationsCreateHandler");
    const responses = await Promise.all(
      [
        { clientEmail: "existing-user@x.io" },
        { clientEmail: "nobody@x.io" },
        { clientEmail: "t@example.com" },
        {},
      ].map(async (body) => {
        const res = await trainersInvitationsCreateHandler.handle(post(body));
        return { status: res.status, body: await res.text() };
      }),
    );
    for (const r of responses) expect(r).toEqual(responses[0]);
    expect(responses[0].status).toBe(410);
  });

  it("answers 410 for non-trainers too (no role signal)", async () => {
    mocks.isTrainer.mockResolvedValue(false);
    const { trainersInvitationsCreateHandler } =
      await import("../trainersInvitationsCreateHandler");
    const res = await trainersInvitationsCreateHandler.handle(
      post({ clientEmail: "a@b.io" }),
    );
    expect(res.status).toBe(410);
  });
});

describe("trainersInvitationsDeleteHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isTrainer.mockResolvedValue(true);
  });

  function del(id: string, headers = auth) {
    return new Request(`http://localhost/trainers/me/invitations/${id}`, {
      method: "DELETE",
      headers,
    });
  }

  it("requires auth", async () => {
    const { trainersInvitationsDeleteHandler } =
      await import("../trainersInvitationsDeleteHandler");
    const res = await trainersInvitationsDeleteHandler.handle(
      new Request("http://localhost/trainers/me/invitations/i1", {
        method: "DELETE",
      }),
    );
    expect(res.status).toBe(401);
  });

  it("403 for non-trainers", async () => {
    mocks.isTrainer.mockResolvedValue(false);
    const { trainersInvitationsDeleteHandler } =
      await import("../trainersInvitationsDeleteHandler");
    const res = await trainersInvitationsDeleteHandler.handle(del("i1"));
    expect(res.status).toBe(403);
    expect(mocks.cancelInvitation).not.toHaveBeenCalled();
  });

  it("200 on successful cancel", async () => {
    mocks.cancelInvitation.mockResolvedValue(true);
    const { trainersInvitationsDeleteHandler } =
      await import("../trainersInvitationsDeleteHandler");
    const res = await trainersInvitationsDeleteHandler.handle(del("i1"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data.success).toBe(true);
    expect(mocks.cancelInvitation).toHaveBeenCalledWith("trainer-id", "i1");
  });

  it("404 when not found / not owned", async () => {
    mocks.cancelInvitation.mockResolvedValue(false);
    const { trainersInvitationsDeleteHandler } =
      await import("../trainersInvitationsDeleteHandler");
    const res = await trainersInvitationsDeleteHandler.handle(del("missing"));
    expect(res.status).toBe(404);
  });
});
