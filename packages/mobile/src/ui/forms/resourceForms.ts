import { t } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import { schemaResolver, trimmed, type ServerFieldMap } from "@/shared/form";
import {
  RESOURCE_TITLE_MAX,
  RESOURCE_URL_MAX,
} from "@/domain/services/coachResources.service";

/**
 * PER-143 resources as react-hook-forms: the C3.7c "Link" sheet and the
 * name for a picked photo ("Upload"). Limits mirror the API (titles 1–120,
 * an https link up to 2,000). The server keeps the final say: its 422
 * `errors[].at` (`title`, `url`) land on these fields.
 */

const titleMessage = () =>
  t("coachTools:resources.nameMessage", { max: RESOURCE_TITLE_MAX });
const urlMessage = () => t("coachTools:resources.urlMessage");

export interface LinkResourceValues {
  title: string;
  url: string;
}

export const linkResourceSchema = Type.Object({
  title: Type.String({
    minLength: 1,
    maxLength: RESOURCE_TITLE_MAX,
    errorMessage: titleMessage,
  }),
  url: Type.String({
    pattern: String.raw`^[Hh][Tt][Tt][Pp][Ss]://[^\s/?#]+\S*$`,
    maxLength: RESOURCE_URL_MAX,
    errorMessage: urlMessage,
  }),
});

export const linkResourceResolver = schemaResolver<LinkResourceValues>(
  linkResourceSchema,
  { prepare: trimmed },
);

export const LINK_RESOURCE_SERVER_FIELDS: ServerFieldMap<LinkResourceValues> = {
  title: {
    field: "title",
    get message() {
      return titleMessage();
    },
  },
  url: {
    field: "url",
    get message() {
      return urlMessage();
    },
  },
};

export interface ResourceNameValues {
  title: string;
}

export const resourceNameSchema = Type.Object({
  title: Type.String({
    minLength: 1,
    maxLength: RESOURCE_TITLE_MAX,
    errorMessage: titleMessage,
  }),
});

export const resourceNameResolver = schemaResolver<ResourceNameValues>(
  resourceNameSchema,
  { prepare: trimmed },
);

export const RESOURCE_NAME_SERVER_FIELDS: ServerFieldMap<ResourceNameValues> = {
  title: {
    field: "title",
    get message() {
      return titleMessage();
    },
  },
};
