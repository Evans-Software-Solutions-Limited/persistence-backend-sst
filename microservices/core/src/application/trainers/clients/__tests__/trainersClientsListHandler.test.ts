/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = {
  isTrainer: vi.fn(),
  getClients: vi.fn(),
  getTrainerClientLimit: vi.fn(),
};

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

vi.mock("../../../repositories/trainerRepository", async (original) => ({
  byAdherenceNullsLast: (
    await original<typeof import("../../../repositories/trainerRepository")>()
  ).byAdherenceNullsLast,
  TrainerRepository: vi.fn().mockImplementation(function () {
    return mocks;
  }),
  InviteError: class InviteError extends Error {},
}));

const invitedSummaries = vi.fn(async () => [
  { profileId: "p1", displayName: "Lena", inviteStatus: "active" },
]);
vi.mock("../../../coaching/clientProfileRepository", () => ({
  ClientProfileRepository: vi.fn().mockImplementation(function () {
    return {
      invitedSummaries,
    };
  }),
}));

// PER-114: per-area adherence comes from the shared calculation (covered by
// adherence/__tests__); pinned here to prove it is merged by client id.
const rosterAdherenceByArea = vi.fn<
  (trainerId: string, clientIds: string[]) => Promise<Map<string, unknown>>
>(
  async () =>
    new Map([
      [
        "c1",
        {
          training: {
            done: 1,
            target: 3,
            label: "1 of 3 in the last 7 days",
            state: "behind",
          },
        },
      ],
    ]),
);
vi.mock("../../../adherence/coachAdherence", () => ({
  rosterAdherenceByArea: (trainerId: string, clientIds: string[]) =>
    rosterAdherenceByArea(trainerId, clientIds),
}));

// PER-188: the check-in line comes from rosterCheckIns (covered by
// coaching/forms tests); pinned here to prove it is merged by client id.
const rosterCheckIns = vi.fn<
  (
    trainerId: string,
    clients: { clientId: string; relationshipId: string }[],
  ) => Promise<Map<string, unknown>>
>(
  async () =>
    new Map([["c1", { state: "toReview", at: "2026-11-29T09:00:00.000Z" }]]),
);
vi.mock("../../../coaching/forms/rosterCheckIns", () => ({
  rosterCheckIns: (
    trainerId: string,
    clients: { clientId: string; relationshipId: string }[],
  ) => rosterCheckIns(trainerId, clients),
}));

// PER-202 / PER-226: programme lines and in person / online come from
// rosterExtras (covered by its own PGlite suite); pinned here to prove they
// are merged by client id for active clients only.
const rosterProgrammes = vi.fn(
  async (_trainerId: string, _clientIds: string[]) =>
    new Map([
      [
        "c1",
        [
          { name: "Lean bulk", week: 6, weeks: 12, endDate: "2027-01-10" },
          { name: "Mobility", week: 2, weeks: 4, endDate: null },
        ],
      ],
    ]),
);
const rosterDelivery = vi.fn(
  async (
    _trainerId: string,
    _clients: { clientId: string; relationshipId: string }[],
  ) => new Map([["c1", "in_person"]]),
);
const rosterDeliveryPlaces = vi.fn(
  async (
    _trainerId: string,
    _clients: { clientId: string; relationshipId: string }[],
  ) => new Map([["c1", "Studio A"]]),
);
vi.mock("../rosterExtras", () => ({
  rosterProgrammes: (trainerId: string, clientIds: string[]) =>
    rosterProgrammes(trainerId, clientIds),
  rosterDelivery: (
    trainerId: string,
    clients: { clientId: string; relationshipId: string }[],
  ) => rosterDelivery(trainerId, clients),
  rosterDeliveryPlaces: (
    trainerId: string,
    clients: { clientId: string; relationshipId: string }[],
  ) => rosterDeliveryPlaces(trainerId, clients),
}));

// PER-212: what each active client shares with this coach.
const LEGACY = {
  workouts: true,
  food: true,
  body: true,
  habits: true,
  photos: false,
  sleep: false,
};
const sharingMock = vi.hoisted(() => vi.fn());
vi.mock("@persistence/db/client", () => ({ getDb: () => ({}) }));
vi.mock("../../../relationships/sharingAreas", async (original) => ({
  ...(await original<object>()),
  sharingForTrainerClients: sharingMock,
}));

describe("trainersClientsListHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sharingMock.mockResolvedValue(new Map([["c1", { ...LEGACY }]]));
    mocks.isTrainer.mockResolvedValue(true);
    mocks.getTrainerClientLimit.mockResolvedValue(20);
    mocks.getClients.mockResolvedValue([
      {
        id: "c1",
        relationshipId: "r1",
        name: "Al Pha",
        adherence: 40,
        band: "atRisk",
        status: "active",
      },
      {
        id: "c2",
        relationshipId: "r2",
        name: "Be Ta",
        adherence: null,
        band: null,
        status: "pending",
      },
    ]);
  });

  it("requires authentication", async () => {
    const { trainersClientsListHandler } =
      await import("../trainersClientsListHandler");
    const res = await trainersClientsListHandler.handle(
      new Request("http://localhost/trainers/me/clients"),
    );
    expect(res.status).toBe(401);
  });

  it("returns 403 for non-trainers", async () => {
    mocks.isTrainer.mockResolvedValue(false);
    const { trainersClientsListHandler } =
      await import("../trainersClientsListHandler");
    const res = await trainersClientsListHandler.handle(
      new Request("http://localhost/trainers/me/clients", {
        headers: { authorization: "Bearer token" },
      }),
    );
    expect(res.status).toBe(403);
    const body = (await res.json()) as any;
    expect(body.message).toBe("Forbidden");
    expect(mocks.getClients).not.toHaveBeenCalled();
  });

  it("returns the roster for a trainer", async () => {
    const { trainersClientsListHandler } =
      await import("../trainersClientsListHandler");
    const res = await trainersClientsListHandler.handle(
      new Request("http://localhost/trainers/me/clients", {
        headers: { authorization: "Bearer token" },
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data).toHaveLength(2);
    expect(body.data[0].id).toBe("c1");
    expect(mocks.getClients).toHaveBeenCalledWith("trainer-id");
    // PER-114: legacy fields untouched; adherenceByArea added per client, only
    // active clients are asked for, and a pending client gets null.
    expect(body.data[0]).toEqual({
      id: "c1",
      relationshipId: "r1",
      name: "Al Pha",
      adherence: 40,
      band: "atRisk",
      status: "active",
      adherenceByArea: {
        training: {
          done: 1,
          target: 3,
          label: "1 of 3 in the last 7 days",
          state: "behind",
        },
      },
      checkIn: { state: "toReview", at: "2026-11-29T09:00:00.000Z" },
      programmes: [
        { name: "Lean bulk", week: 6, weeks: 12, endDate: "2027-01-10" },
        { name: "Mobility", week: 2, weeks: 4, endDate: null },
      ],
      delivery: "in_person",
      deliveryPlace: "Studio A",
      sharing: LEGACY,
    });
    expect(body.data[1].adherenceByArea).toBeNull();
    // PER-212: sharing is read for active clients only; pending → null.
    expect(body.data[1].sharing).toBeNull();
    expect(sharingMock).toHaveBeenCalledWith(expect.anything(), "trainer-id", [
      "c1",
    ]);
    // PER-188: check-ins are asked for active clients on their current
    // relationship only; a pending client gets null.
    expect(body.data[1].checkIn).toBeNull();
    expect(rosterCheckIns).toHaveBeenCalledWith("trainer-id", [
      { clientId: "c1", relationshipId: "r1" },
    ]);
    expect(rosterAdherenceByArea).toHaveBeenCalledWith("trainer-id", ["c1"]);
    // PER-108: invited profiles ride alongside as a sibling field.
    expect(body.invited).toEqual([
      { profileId: "p1", displayName: "Lena", inviteStatus: "active" },
    ]);
    expect(invitedSummaries).toHaveBeenCalledWith("trainer-id");
    // PER-202 / PER-226: a pending client has no programme lines or delivery;
    // both reads are scoped to the caller and their active clients; the seat
    // cap is the caller's own.
    expect(body.data[1].programmes).toEqual([]);
    expect(body.data[1].delivery).toBeNull();
    // PER-208: the in-person place, read the same scoped way.
    expect(body.data[1].deliveryPlace).toBeNull();
    expect(rosterDeliveryPlaces).toHaveBeenCalledWith("trainer-id", [
      { clientId: "c1", relationshipId: "r1" },
    ]);
    expect(rosterProgrammes).toHaveBeenCalledWith("trainer-id", ["c1"]);
    expect(rosterDelivery).toHaveBeenCalledWith("trainer-id", [
      { clientId: "c1", relationshipId: "r1" },
    ]);
    expect(mocks.getTrainerClientLimit).toHaveBeenCalledWith("trainer-id");
    expect(body.seatLimit).toBe(20);
  });

  it("sends a null seat cap when the plan's limit is unknown", async () => {
    mocks.getTrainerClientLimit.mockResolvedValue(null);
    const { trainersClientsListHandler } =
      await import("../trainersClientsListHandler");
    const res = await trainersClientsListHandler.handle(
      new Request("http://localhost/trainers/me/clients", {
        headers: { authorization: "Bearer token" },
      }),
    );
    const body = (await res.json()) as any;
    expect(body.seatLimit).toBeNull();
  });

  it("PER-212: a client not sharing Workouts and records has the workout numbers emptied", async () => {
    sharingMock.mockResolvedValue(
      new Map([["c1", { ...LEGACY, workouts: false }]]),
    );
    const { trainersClientsListHandler } =
      await import("../trainersClientsListHandler");
    const res = await trainersClientsListHandler.handle(
      new Request("http://localhost/trainers/me/clients", {
        headers: { authorization: "Bearer token" },
      }),
    );
    const body = (await res.json()) as any;
    expect(body.data[0]).toMatchObject({
      id: "c1",
      adherence: null,
      band: null,
      lastSeenAt: null,
      flags: [],
      sharing: { ...LEGACY, workouts: false },
    });
    // The pending client is untouched.
    expect(body.data[1]).toMatchObject({ id: "c2", sharing: null });
  });

  it("PER-212: the roster is re-sorted after masking, so a hidden client joins the no-adherence group at the end", async () => {
    mocks.getClients.mockResolvedValue([
      // getClients' order: adherence ascending, nulls last.
      {
        id: "c1",
        relationshipId: "r1",
        adherence: 20,
        band: "atRisk",
        status: "active",
      },
      {
        id: "c3",
        relationshipId: "r3",
        adherence: 60,
        band: "wobbling",
        status: "active",
      },
      {
        id: "c4",
        relationshipId: "r4",
        adherence: 90,
        band: "strong",
        status: "active",
      },
      {
        id: "c2",
        relationshipId: "r2",
        adherence: null,
        band: null,
        status: "pending",
      },
    ]);
    sharingMock.mockResolvedValue(
      new Map([
        ["c1", { ...LEGACY, workouts: false }],
        ["c3", { ...LEGACY }],
        ["c4", { ...LEGACY }],
      ]),
    );
    const { trainersClientsListHandler } =
      await import("../trainersClientsListHandler");
    const res = await trainersClientsListHandler.handle(
      new Request("http://localhost/trainers/me/clients", {
        headers: { authorization: "Bearer token" },
      }),
    );
    const body = (await res.json()) as any;
    expect(body.data.map((c: any) => [c.id, c.adherence])).toEqual([
      ["c3", 60],
      ["c4", 90],
      // Nulls in client-id order.
      ["c1", null],
      ["c2", null],
    ]);
  });

  it("PER-212: hidden clients in the null group are ordered by client id, not by their hidden adherence", async () => {
    mocks.getClients.mockResolvedValue([
      // getClients' order, from the unmasked numbers: c5 (15%) before c4 (90%).
      {
        id: "c5",
        relationshipId: "r5",
        adherence: 15,
        band: "atRisk",
        status: "active",
      },
      {
        id: "c4",
        relationshipId: "r4",
        adherence: 90,
        band: "strong",
        status: "active",
      },
      {
        id: "c3",
        relationshipId: "r3",
        adherence: null,
        band: null,
        status: "active",
      },
    ]);
    sharingMock.mockResolvedValue(
      new Map([
        ["c5", { ...LEGACY, workouts: false }],
        ["c4", { ...LEGACY, workouts: false }],
        ["c3", { ...LEGACY }],
      ]),
    );
    const { trainersClientsListHandler } =
      await import("../trainersClientsListHandler");
    const res = await trainersClientsListHandler.handle(
      new Request("http://localhost/trainers/me/clients", {
        headers: { authorization: "Bearer token" },
      }),
    );
    const body = (await res.json()) as any;
    expect(body.data.map((c: any) => [c.id, c.adherence])).toEqual([
      ["c3", null],
      ["c4", null],
      ["c5", null],
    ]);
  });

  it("PER-212: with no client hidden, getClients' order is kept exactly (1.2.0)", async () => {
    mocks.getClients.mockResolvedValue([
      {
        id: "c9",
        relationshipId: "r9",
        adherence: null,
        band: null,
        status: "active",
      },
      {
        id: "c3",
        relationshipId: "r3",
        adherence: null,
        band: null,
        status: "active",
      },
    ]);
    sharingMock.mockResolvedValue(
      new Map([
        ["c9", { ...LEGACY }],
        ["c3", { ...LEGACY }],
      ]),
    );
    const { trainersClientsListHandler } =
      await import("../trainersClientsListHandler");
    const res = await trainersClientsListHandler.handle(
      new Request("http://localhost/trainers/me/clients", {
        headers: { authorization: "Bearer token" },
      }),
    );
    const body = (await res.json()) as any;
    expect(body.data.map((c: any) => c.id)).toEqual(["c9", "c3"]);
  });
});
