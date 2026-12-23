import { t } from "@persistence/i18n";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { applyServerErrors } from "@/lib/form";
import { useT } from "@/lib/useT";
import { newIdempotencyKey } from "../api/coachApi";
import type { CoachResource } from "../api/types";
import {
  linkServerFields,
  RESOURCE_FILE_ACCEPT,
  RESOURCE_TITLE_MAX,
  RESOURCE_URL_MAX,
  uploadServerFields,
  linkResolver,
  resourceError,
  uploadResolver,
  type LinkFormValues,
  type UploadFormValues,
} from "../lib/resources";
import { Dialog, Notice } from "../ui/parts";

/**
 * C5b "Replace file" (PER-211): a new file for a library resource, kept
 * under the same resource, so every client who has it gets the new file and
 * its shares and opens stay. For a link, the same dialog changes the link.
 * react-hook-form with the Upload and Add link resolvers; the server's 422s
 * land on the fields; a 409 (changed elsewhere) shows in the banner and the
 * container loads the latest revision, so trying again works.
 * `onReplaceFile` / `onReplaceLink` throw on failure.
 */
export function ReplaceResourceDialog({
  resource,
  offline,
  onReplaceFile,
  onReplaceLink,
  onClose,
}: {
  resource: CoachResource;
  offline: boolean;
  onReplaceFile: (values: UploadFormValues, uploadKey: string) => Promise<void>;
  onReplaceLink: (values: LinkFormValues) => Promise<void>;
  onClose: () => void;
}) {
  return resource.kind === "link" ? (
    <ReplaceLink resource={resource} onSave={onReplaceLink} onClose={onClose} />
  ) : (
    <ReplaceFile
      resource={resource}
      offline={offline}
      onSave={onReplaceFile}
      onClose={onClose}
    />
  );
}

function bannerFor(e: unknown, fallback: string): string {
  const code = (e as { code?: unknown } | null)?.code;
  if (code === "revision_conflict") {
    return t("webCoachTools:resources.conflict");
  }
  return resourceError(e, null, fallback);
}

function ReplaceFile({
  resource,
  offline,
  onSave,
  onClose,
}: {
  resource: CoachResource;
  offline: boolean;
  onSave: (values: UploadFormValues, uploadKey: string) => Promise<void>;
  onClose: () => void;
}) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  // One upload key per chosen file, kept across retries; a new file gets a
  // new one (as UploadDialog does, #580).
  const [uploadKey, setUploadKey] = useState(newIdempotencyKey);
  const form = useForm<UploadFormValues>({
    resolver: uploadResolver,
    defaultValues: { title: resource.title, file: null },
  });
  const { errors, isSubmitting } = form.formState;
  const submit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await onSave(values, uploadKey);
    } catch (e) {
      if (applyServerErrors(e, form.setError, uploadServerFields())) return;
      setError(bannerFor(e, t("webCoachTools:resources.replaceFileFailed")));
    }
  });
  return (
    <Dialog
      title={t("webCoachTools:resources.replaceTitle", {
        title: resource.title,
      })}
      onClose={onClose}
    >
      <form
        noValidate
        onSubmit={(e) => void submit(e)}
        style={{ display: "grid", gap: 14, marginTop: 12 }}
      >
        <p className="sub" style={{ margin: 0 }}>
          {t("webCoachTools:resources.replaceFileHint")}
        </p>
        {offline && (
          <Notice tone="info">
            {t("webCoachTools:resources.replaceOffline")}
          </Notice>
        )}
        {error && <Notice tone="error">{error}</Notice>}
        <div>
          <label className="fl" htmlFor="replace-file">
            {t("webCoachTools:resources.newFile")}
          </label>
          <input
            id="replace-file"
            className="fld"
            type="file"
            accept={RESOURCE_FILE_ACCEPT}
            style={{ paddingTop: 10 }}
            aria-invalid={!!errors.file}
            onChange={(e) => {
              setUploadKey(newIdempotencyKey());
              form.setValue("file", e.target.files?.[0] ?? null, {
                shouldValidate: true,
              });
            }}
          />
          <span className="hint">{t("webCoachTools:resources.fileRules")}</span>
          {errors.file?.message && (
            <span className="err">{errors.file.message}</span>
          )}
        </div>
        <div>
          <label className="fl" htmlFor="replace-file-title">
            {t("webCoachTools:resources.name")}
          </label>
          <input
            id="replace-file-title"
            className="fld"
            maxLength={RESOURCE_TITLE_MAX}
            aria-invalid={!!errors.title}
            {...form.register("title")}
          />
          {errors.title?.message && (
            <span className="err">{errors.title.message}</span>
          )}
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" className="btn sm ghost" onClick={onClose}>
            {t("common:cancel")}
          </button>
          <button
            type="submit"
            className="btn v sm"
            disabled={isSubmitting || offline}
          >
            {isSubmitting
              ? t("webCoachTools:resources.replacing")
              : t("webCoachTools:resources.replaceFile")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function ReplaceLink({
  resource,
  onSave,
  onClose,
}: {
  resource: CoachResource;
  onSave: (values: LinkFormValues) => Promise<void>;
  onClose: () => void;
}) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<LinkFormValues>({
    resolver: linkResolver,
    defaultValues: { title: resource.title, url: resource.url ?? "" },
  });
  const { errors, isSubmitting } = form.formState;
  const submit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await onSave(values);
    } catch (e) {
      if (applyServerErrors(e, form.setError, linkServerFields())) return;
      setError(bannerFor(e, t("webCoachTools:resources.replaceLinkFailed")));
    }
  });
  return (
    <Dialog
      title={t("webCoachTools:resources.replaceTitle", {
        title: resource.title,
      })}
      onClose={onClose}
    >
      <form
        noValidate
        onSubmit={(e) => void submit(e)}
        style={{ display: "grid", gap: 14, marginTop: 12 }}
      >
        <p className="sub" style={{ margin: 0 }}>
          {t("webCoachTools:resources.replaceLinkHint")}
        </p>
        {error && <Notice tone="error">{error}</Notice>}
        <div>
          <label className="fl" htmlFor="replace-link-url">
            {t("webCoachTools:resources.link")}
          </label>
          <input
            id="replace-link-url"
            className="fld"
            type="url"
            inputMode="url"
            maxLength={RESOURCE_URL_MAX}
            aria-invalid={!!errors.url}
            {...form.register("url")}
          />
          {errors.url?.message && (
            <span className="err">{errors.url.message}</span>
          )}
        </div>
        <div>
          <label className="fl" htmlFor="replace-link-title">
            {t("webCoachTools:resources.name")}
          </label>
          <input
            id="replace-link-title"
            className="fld"
            maxLength={RESOURCE_TITLE_MAX}
            aria-invalid={!!errors.title}
            {...form.register("title")}
          />
          {errors.title?.message && (
            <span className="err">{errors.title.message}</span>
          )}
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" className="btn sm ghost" onClick={onClose}>
            {t("common:cancel")}
          </button>
          <button type="submit" className="btn v sm" disabled={isSubmitting}>
            {isSubmitting
              ? t("webCoachTools:say.saving")
              : t("webCoachTools:resources.replaceLink")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
