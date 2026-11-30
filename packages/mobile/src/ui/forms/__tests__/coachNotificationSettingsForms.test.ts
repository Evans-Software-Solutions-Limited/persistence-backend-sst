import type { CoachSettingsSaveError } from "@/domain/ports/api.port";
import {
  NEED_BOTH_MESSAGE,
  SAME_MESSAGE,
  TIME_MESSAGE,
  coachNotificationSettingsResolver,
  quietInput,
  quietRules,
  quietServerError,
  settingsToValues,
  type CoachNotificationSettingsValues,
} from "../coachNotificationSettingsForms";

const values = (
  over: Partial<CoachNotificationSettingsValues> = {},
): CoachNotificationSettingsValues => ({
  channels: { record_hit: "push" },
  quietEnabled: true,
  quietFrom: "21:00",
  quietUntil: "07:00",
  ...over,
});

const resolve = (v: CoachNotificationSettingsValues) =>
  coachNotificationSettingsResolver(v, undefined, {
    fields: {},
    shouldUseNativeValidation: false,
  });

describe("C6e settings form", () => {
  it("accepts good values and refuses bad times and channels", async () => {
    expect((await resolve(values())).errors).toEqual({});
    const bad = await resolve(values({ quietFrom: "25:00" }));
    expect(bad.errors.quietFrom?.message).toBe(TIME_MESSAGE);
    const channel = await resolve(
      values({ channels: { record_hit: "fax" as never } }),
    );
    expect(Object.keys(channel.errors)).toContain("channels");
  });

  it("quiet hours that are on need two different times", () => {
    expect(quietRules(values({ quietEnabled: false, quietFrom: "" }))).toEqual(
      {},
    );
    expect(quietRules(values({ quietFrom: "" }))).toEqual({
      quietFrom: NEED_BOTH_MESSAGE,
    });
    expect(quietRules(values({ quietUntil: "" }))).toEqual({
      quietUntil: NEED_BOTH_MESSAGE,
    });
    expect(quietRules(values({ quietUntil: "21:00" }))).toEqual({
      quietUntil: SAME_MESSAGE,
    });
    expect(quietRules(values())).toEqual({});
  });

  it("maps settings to values and quiet hours to a PUT body", () => {
    expect(
      settingsToValues({
        channels: { record_hit: "off" },
        defaults: {},
        quietHours: { enabled: false, from: null, until: null },
        timeZone: "Europe/London",
        emailAvailable: false,
        revision: 1,
        updatedAt: null,
      }),
    ).toEqual({
      channels: { record_hit: "off" },
      quietEnabled: false,
      quietFrom: "",
      quietUntil: "",
    });
    expect(quietInput(values({ quietFrom: "" }))).toEqual({
      quietHours: { enabled: true, from: null, until: "07:00" },
    });
  });

  it("puts the server's quiet-hours refusals on the right field", () => {
    const e = (
      over: Partial<CoachSettingsSaveError>,
    ): CoachSettingsSaveError => ({
      kind: "api",
      code: "unknown",
      message: "x",
      status: 400,
      serverCode: "invalid_settings",
      serverMessage: "quiet hours need from and until",
      ...over,
    });
    expect(quietServerError(e({}))).toEqual({
      field: "quietFrom",
      message: NEED_BOTH_MESSAGE,
    });
    expect(
      quietServerError(e({ serverMessage: "quiet hours must differ" })),
    ).toEqual({ field: "quietUntil", message: SAME_MESSAGE });
    expect(
      quietServerError(e({ serverMessage: "quiet hours must be HH:MM" })),
    ).toEqual({ field: "quietFrom", message: TIME_MESSAGE });
    expect(
      quietServerError(e({ serverMessage: "unknown channel" })),
    ).toBeNull();
    expect(quietServerError(e({ serverMessage: undefined }))).toBeNull();
    expect(quietServerError(e({ status: 409 }))).toBeNull();
    expect(quietServerError(e({ serverCode: "other" }))).toBeNull();
  });
});
