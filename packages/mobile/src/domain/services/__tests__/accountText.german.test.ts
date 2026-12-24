import { setCurrentLanguage, t } from "@persistence/i18n";
import { classifyPurchasesError } from "@/adapters/purchases/revenuecat.adapter";
import { relativeTime } from "@/application/notifications/grouping";
import { notificationTypeLabel } from "@/domain/models/notification";
import type { LoadoutPreviewRow } from "@/domain/models/loadout";
import type { SyncQueueEntry } from "@/domain/ports/storage.port";
import { gymResolver, type GymFormValues } from "@/ui/forms/gymForms";
import {
  featureName,
  planName,
  pricePerMonth,
  pricePerYear,
  syncEntryParts,
} from "@/ui/components/subscription/planText";
import {
  describeLoadoutRow,
  describeMatchSignals,
  describeVariationSaveError,
  groupEquipmentForPicker,
} from "../loadout.service";
import { recommendOnboardingPlan } from "../onboardingRecommendation";
import { payUpFrontIntroOfferFromIntroPrice } from "../purchaseOfferings";

const entry = (over: Partial<SyncQueueEntry>) =>
  ({
    entityType: "workout",
    createdAt: "2026-03-05T23:30:00.000Z",
    ...over,
  }) as SyncQueueEntry;

const row = (reason: Partial<LoadoutPreviewRow["reason"]>) =>
  ({
    reason: {
      code: "equipment_unavailable",
      missingEquipment: [],
      matchedOn: [],
      flags: [],
      note: null,
      ...reason,
    },
  }) as unknown as LoadoutPreviewRow;

beforeEach(() => setCurrentLanguage("de"));
afterEach(() => setCurrentLanguage("en"));

describe("account text in German", () => {
  it("names the free plan, and leaves the paid plans' names alone", () => {
    expect(planName("free")).not.toBe("Free");
    expect(planName("premium")).toBe("Premium");
    expect(featureName("ai_workout")).toBe("KI-Workouts");
  });

  it("writes prices with a decimal comma and the pound sign last", () => {
    expect(pricePerMonth(12.99)).toBe("12,99 £/Monat");
    expect(pricePerYear(129.99)).toBe("129,99 £/Jahr");
  });

  it("says what a queued change was, and the UTC day it was made", () => {
    expect(syncEntryParts(entry({}))).toEqual({
      item: "Workout",
      date: "5. März 2026",
    });
    expect(syncEntryParts(entry({ entityType: "recipe" })).item).toBe("Rezept");
    // A type from a newer build is shown as it is stored.
    expect(syncEntryParts(entry({ entityType: "new_thing" })).item).toBe(
      "new_thing",
    );
  });

  it("keeps the stored day in English", () => {
    setCurrentLanguage("en");
    expect(syncEntryParts(entry({}))).toEqual({
      item: "workout",
      date: "2026-03-05",
    });
  });

  it("shortens how long ago a notification came", () => {
    const now = Date.parse("2026-03-05T12:00:00Z");
    const ago = (minutes: number) =>
      relativeTime(new Date(now - minutes * 60_000).toISOString(), now);
    expect(ago(0)).toBe("jetzt");
    expect(ago(5)).toBe("5 Min.");
    expect(ago(180)).toBe("3 Std.");
    expect(ago(2 * 1440)).toBe("2 T.");
    expect(ago(14 * 1440)).toBe("2 Wo.");
    expect(ago(60 * 1440)).toBe("4. Jan.");
    expect(relativeTime("not a date", now)).toBe("");
  });

  it("names notification types, and has a word for one with no name", () => {
    expect(notificationTypeLabel("friend_request")).toBe(
      "Freundschaftsanfragen",
    );
    expect(notificationTypeLabel("")).toBe("Mitteilung");
  });

  it("reads the kind of purchase error the same way in any language", () => {
    expect(classifyPurchasesError({ message: "Network down" }).kind).toBe(
      "network",
    );
    const german = classifyPurchasesError({});
    setCurrentLanguage("en");
    const english = classifyPurchasesError({});
    expect(german.kind).toBe(english.kind);
    expect(german.message).not.toBe(english.message);
  });

  it("counts an intro offer's period, in the language in use when it is read", () => {
    const offer = (units: number) =>
      payUpFrontIntroOfferFromIntroPrice({
        price: 30,
        priceString: "£30.00",
        cycles: 1,
        periodUnit: "MONTH",
        periodNumberOfUnits: units,
      });
    const six = offer(6);
    expect(offer(1)?.periodLabel).toBe("1 Monat");
    expect(six?.periodLabel).toBe("6 Monate");
    setCurrentLanguage("en");
    expect(six?.periodLabel).toBe("6 months");
  });

  it("gives a coach's reasons for a plan", () => {
    const { reasons } = recommendOnboardingPlan({
      path: "coach",
      coachClientBand: null,
      intentKeys: [],
    });
    expect(reasons).toContain(
      "Wöchentliche KI-Zusammenfassungen zu jedem Kunden",
    );
  });
});

describe("Loadout text in German", () => {
  it("lists what a swap matches with commas and “und”", () => {
    expect(describeMatchSignals(["primary_muscles"])).toBe(
      "gleiche Hauptmuskeln",
    );
    expect(
      describeMatchSignals(["primary_muscles", "difficulty", "movement_type"]),
    ).toBe(
      "gleiche Hauptmuskeln, gleicher Schwierigkeitsgrad und gleiches Bewegungsmuster",
    );
  });

  it("names the missing equipment", () => {
    const names = new Map([["cable", "Kabelzug"]]);
    expect(
      describeLoadoutRow(row({ missingEquipment: ["cable"] }), names),
    ).toMatchObject({
      badge: "ERSETZT",
      explanation: "Nicht vorhanden: Kabelzug",
    });
    expect(
      describeLoadoutRow(
        row({ code: "no_candidate", missingEquipment: ["cable"] }),
        names,
      ).explanation,
    ).toBe("Mit deinen Geräten gibt es keinen Ersatz. Nötig: Kabelzug.");
  });

  it("groups equipment under German headings, and keeps the stored category", () => {
    const groups = groupEquipmentForPicker([
      {
        id: "1",
        name: "barbell",
        displayName: "Barbell",
        category: "machines",
      },
      { id: "2", name: "odd", displayName: "Odd", category: null },
    ] as unknown as Parameters<typeof groupEquipmentForPicker>[0]);
    expect(groups.map(({ category, label }) => [category, label])).toEqual([
      ["machines", "Maschinen"],
      ["other", "Sonstiges"],
    ]);
  });

  it("says why a save failed", () => {
    const error = (over: object) =>
      describeVariationSaveError({
        code: "server",
        message: "",
        ...over,
      } as Parameters<typeof describeVariationSaveError>[0]);
    expect(error({ code: "network" })).toContain("Server ist nicht erreichbar");
    expect(error({})).toBe(
      "Diese Variante konnte nicht gespeichert werden. Versuche es gleich noch einmal.",
    );
    // The placeholder for a failure without a message says nothing.
    expect(error({ message: t("common:api.failed") })).toBe(error({}));
    expect(error({ message: "Zu viele Übungen" })).toBe(
      "Diese Variante konnte nicht gespeichert werden: Zu viele Übungen",
    );
  });

  it("asks for a gym's name and equipment in the language in use", async () => {
    const messages = async () => {
      const { errors } = await gymResolver(
        { name: " ", equipmentTypeIds: [] } as GymFormValues,
        undefined,
        { fields: {}, names: [], shouldUseNativeValidation: false },
      );
      return JSON.stringify(errors);
    };
    const german = await messages();
    expect(german).toContain("Gib dem Studio einen Namen.");
    expect(german).toContain("Wähle mindestens ein Gerät aus.");
    setCurrentLanguage("en");
    expect(await messages()).toContain("Give this gym a name.");
  });
});
