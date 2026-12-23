import { t, translator } from "@persistence/i18n";
import {
  CLIENT_PROFILE_LIMITS,
  CLIENT_SETTINGS_LIMITS,
  CLIENT_SETUP_LIMITS,
} from "@persistence/form-limits";
import { Type, type TObject } from "@sinclair/typebox";
import type { Resolver } from "react-hook-form";
import { schemaResolver, trimmed, type ServerFieldMap } from "@/shared/form";
import type {
  AlertMode,
  ClientProfile,
  ClientSettings,
  Features,
  ProfileFields,
  SetupItem,
  SetupSection,
} from "@/domain/models/coachClientProfiles";
import {
  EMAIL_PATTERN,
  contactOf,
  joinName,
  parseContact,
  splitName,
  welcomeText,
} from "@/domain/services/coachClientProfiles.service";
import { ruleFieldsSchema } from "./ruleForms";

/**
 * PER-125 (APP-A2): the iPhone add-client flow and C3.9 on react-hook-form,
 * with the same rules (and copy) as the web workspace's (PER-147): limits
 * from `@persistence/form-limits`, which the API enforces too.
 *
 * These forms save through the offline queue, so the server answers later:
 * a 409 comes back through the queue's conflict state ("Updated on another
 * device"). The online-only declaration maps its refusal with
 * `applyServerErrors`.
 */

// ── 1 Who (C11f) ─────────────────────────────────────────────────────────────

export interface WhoValues {
  first: string;
  last: string;
  contact: string;
  goal: string;
  notes: string;
}

export const EMPTY_WHO: WhoValues = {
  first: "",
  last: "",
  contact: "",
  goal: "",
  notes: "",
};

export const NAME_MAX = CLIENT_PROFILE_LIMITS.displayNameMax;
const contactMessage = () => t("coach:forms.email");
const nameMessage = () => t("coach:forms.nameMax", { max: NAME_MAX });
const goalMessage = () => t("coach:forms.goalMax");
const notesMessage = () => t("coach:forms.notesMax");

// The English wording, for the tests.
const english = translator("en");
export const CONTACT_MESSAGE = english("coach:forms.email");
export const NAME_MESSAGE = english("coach:forms.nameMax", { max: NAME_MAX });
export const TARGETS_MESSAGE = english("coach:forms.targets");
export const WELCOME_MESSAGE = english("coach:forms.welcomeMax");
export const SESSIONS_MESSAGE = english("coach:forms.sessions");

export const whoSchema = Type.Object({
  first: Type.String({
    minLength: 1,
    errorMessage: () => t("coach:forms.firstName"),
  }),
  last: Type.String(),
  contact: Type.Union(
    [
      Type.String({ maxLength: 0 }),
      Type.String({
        pattern: EMAIL_PATTERN,
        maxLength: CLIENT_PROFILE_LIMITS.contactEmailMax,
      }),
    ],
    { errorMessage: contactMessage },
  ),
  goal: Type.String({
    maxLength: CLIENT_PROFILE_LIMITS.goalMax,
    errorMessage: goalMessage,
  }),
  notes: Type.String({
    maxLength: CLIENT_PROFILE_LIMITS.privateNotesMax,
    errorMessage: notesMessage,
  }),
});

/** The name is checked as the API sees it: first and last joined. */
export function whoNameRule(v: WhoValues): Record<string, string> {
  return joinName(v.first, v.last).length > NAME_MAX
    ? { [v.last ? "last" : "first"]: nameMessage() }
    : {};
}

export const whoResolver = schemaResolver<WhoValues>(whoSchema, {
  prepare: trimmed,
  refine: whoNameRule,
});

export const WHO_SERVER_FIELDS: ServerFieldMap<WhoValues> = {
  displayName: {
    field: "first",
    get message() {
      return nameMessage();
    },
  },
  contactEmail: {
    field: "contact",
    get message() {
      return contactMessage();
    },
  },
  goal: {
    field: "goal",
    get message() {
      return goalMessage();
    },
  },
  privateNotes: {
    field: "notes",
    get message() {
      return notesMessage();
    },
  },
};

export function whoValuesFrom(p: ClientProfile): WhoValues {
  const { first, last } = splitName(p.displayName);
  return {
    first,
    last,
    contact: contactOf(p),
    goal: p.goal ?? "",
    notes: p.privateNotes ?? "",
  };
}

/**
 * Valid values (the resolver passed) → the API's profile fields. The field
 * is email only: a new profile has no phone, and an edit never sends one
 * (`changedProfileFields` leaves `contactPhone` out).
 */
export function toProfileFields(v: WhoValues): ProfileFields {
  const contact = parseContact(v.contact);
  const blank = (s: string) => (s.trim() ? s.trim() : null);
  return {
    displayName: joinName(v.first, v.last),
    contactEmail: contact.kind === "email" ? contact.value : null,
    contactPhone: null,
    goal: blank(v.goal),
    privateNotes: blank(v.notes),
  };
}

/** Only what changed, so an edit never overwrites a field it didn't touch. */
export function changedProfileFields(
  before: ClientProfile,
  after: ProfileFields,
): Partial<ProfileFields> {
  const out: Partial<ProfileFields> = {};
  for (const key of [
    "displayName",
    "contactEmail",
    "goal",
    "privateNotes",
  ] as const) {
    if ((before[key] ?? null) !== (after[key] ?? null)) {
      out[key] = after[key] as never;
    }
  }
  return out;
}

// ── 2 Set up: one section page (C11l–r) ──────────────────────────────────────

export interface SetupFormValues {
  section: SetupSection;
  items: SetupItem[];
}

const tooMany = () => t("coach:forms.tooMany");

const amount = (maximum: number) =>
  Type.Number({
    minimum: 0,
    maximum,
    errorMessage: () => t("coach:forms.targets"),
  });

const item = (config: TObject = Type.Object({})) =>
  Type.Object({
    refId: Type.Union([Type.String(), Type.Null()]),
    sortOrder: Type.Integer({ minimum: 0 }),
    config,
  });

/** The API's per-section caps (`setupSections.ts` handlers). */
const picker = (maxItems: number) =>
  Type.Object({
    section: Type.String(),
    items: Type.Array(item(), { maxItems, errorMessage: tooMany }),
  });

export const SETUP_SCHEMAS: Record<SetupSection, TObject> = {
  starter_form: picker(20),
  repeating_form: Type.Object({
    section: Type.String(),
    items: Type.Array(
      item(
        Type.Object({
          override: Type.Optional(Type.Partial(ruleFieldsSchema)),
        }),
      ),
      { maxItems: 20, errorMessage: tooMany },
    ),
  }),
  programme: picker(50),
  meal_plan: picker(10),
  resource: picker(20),
  nutrition_target: Type.Object({
    section: Type.String(),
    items: Type.Array(
      item(
        Type.Object({
          dailyKcal: amount(CLIENT_SETUP_LIMITS.maxKcal),
          proteinG: amount(CLIENT_SETUP_LIMITS.maxMacroG),
          carbsG: amount(CLIENT_SETUP_LIMITS.maxMacroG),
          fatG: amount(CLIENT_SETUP_LIMITS.maxMacroG),
        }),
      ),
      { maxItems: 1 },
    ),
  }),
  welcome_message: Type.Object({
    section: Type.String(),
    items: Type.Array(
      item(
        Type.Object({
          text: Type.String({
            maxLength: CLIENT_SETUP_LIMITS.welcomeMessageMax,
            errorMessage: () => t("coach:forms.welcomeMax"),
          }),
        }),
      ),
      { maxItems: 1 },
    ),
  }),
};

/**
 * The server trims the welcome text before it checks the length (and an
 * empty message is no message), and treats a null check-in override as none.
 */
export function prepareSetup(values: SetupFormValues): SetupFormValues {
  if (values.section === "repeating_form") {
    return {
      ...values,
      items: values.items.map((i) => {
        if (i.config.override !== null) return i;
        const { override: _none, ...config } = i.config;
        return { ...i, config };
      }),
    };
  }
  if (values.section !== "welcome_message") return values;
  return {
    ...values,
    items: values.items
      .map((i) => ({
        ...i,
        config: { ...i.config, text: welcomeText(i).trim() },
      }))
      .filter((i) => i.config.text !== ""),
  };
}

const setupResolvers = Object.fromEntries(
  (Object.keys(SETUP_SCHEMAS) as SetupSection[]).map((s) => [
    s,
    schemaResolver<SetupFormValues>(SETUP_SCHEMAS[s], {
      prepare: prepareSetup,
    }),
  ]),
) as Record<SetupSection, Resolver<SetupFormValues>>;

/** One resolver for the page: it checks the section the form is showing. */
export const setupResolver: Resolver<SetupFormValues> = (values, ctx, opts) =>
  setupResolvers[values.section](values, ctx, opts);

// ── C3.9 settings ────────────────────────────────────────────────────────────

export interface SettingsFormValues {
  trackTraining: boolean;
  trackCalories: boolean;
  sessionsPerWeek: number | null;
  alertMode: AlertMode;
  features: Features;
}

export const settingsSchema = Type.Object({
  trackTraining: Type.Boolean(),
  trackCalories: Type.Boolean(),
  sessionsPerWeek: Type.Union(
    [
      Type.Integer({
        minimum: CLIENT_SETTINGS_LIMITS.sessionsPerWeekMin,
        maximum: CLIENT_SETTINGS_LIMITS.sessionsPerWeekMax,
      }),
      Type.Null(),
    ],
    { errorMessage: () => t("coach:forms.sessions") },
  ),
  alertMode: Type.Union([
    Type.Literal("default"),
    Type.Literal("mute"),
    Type.Literal("everything"),
  ]),
  features: Type.Record(Type.String(), Type.Boolean()),
});

export const settingsResolver =
  schemaResolver<SettingsFormValues>(settingsSchema);

export function settingsValues(s: ClientSettings): SettingsFormValues {
  return {
    trackTraining: s.trackTraining,
    trackCalories: s.trackCalories,
    sessionsPerWeek: s.sessionsPerWeek,
    alertMode: s.alertMode,
    features: s.features,
  };
}

// ── The coach declaration (D6b) ──────────────────────────────────────────────

export interface DeclarationValues {
  agreed: boolean;
}

export const declarationSchema = Type.Object({
  agreed: Type.Literal(true, {
    errorMessage: () => t("coach:declaration.tickBox"),
  }),
});

export const declarationResolver =
  schemaResolver<DeclarationValues>(declarationSchema);

export const DECLARATION_SERVER_FIELDS: ServerFieldMap<DeclarationValues> = {
  statementVersion: {
    field: "agreed",
    get message() {
      return t("coach:declaration.changed");
    },
  },
};
