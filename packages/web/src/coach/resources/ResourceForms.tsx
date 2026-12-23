import { useState } from "react";
import { useForm } from "react-hook-form";
import { applyServerErrors } from "@/lib/form";
import { useT } from "@/lib/useT";
import {
  linkServerFields,
  RESOURCE_FILE_ACCEPT,
  RESOURCE_TITLE_MAX,
  RESOURCE_URL_MAX,
  uploadServerFields,
  linkResolver,
  resourceError,
  titleFromFileName,
  uploadResolver,
  type LinkFormValues,
  type UploadFormValues,
} from "../lib/resources";
import { Dialog, Notice } from "../ui/parts";
import { newResourceKeys, type ResourceKeys } from "./useNewResource";

/**
 * Add link and Upload (C3.7 picker "Upload" / "Link", C5b "Add link" /
 * "Upload"). Both are react-hook-form with a TypeBox resolver; the server's
 * 422s land on the fields, anything else shows in the dialog's banner.
 * `onSave` throws on failure and resolves when saved.
 */

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <span className="err" id={id}>
      {message}
    </span>
  ) : null;
}

export function LinkDialog({
  onSave,
  onClose,
  hint,
}: {
  onSave: (values: LinkFormValues, keys: ResourceKeys) => Promise<void>;
  onClose: () => void;
  hint?: string;
}) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  // Same keys on every Save while this dialog is open (a retry after a lost
  // answer must not add the link twice).
  const [keys] = useState<ResourceKeys>(newResourceKeys);
  const form = useForm<LinkFormValues>({
    resolver: linkResolver,
    defaultValues: { title: "", url: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await onSave(values, keys);
    } catch (e) {
      if (applyServerErrors(e, form.setError, linkServerFields())) return;
      setError(
        resourceError(e, null, t("webCoachTools:resources.addLinkFailed")),
      );
    }
  });

  return (
    <Dialog title={t("webCoachTools:resources.addLinkTitle")} onClose={onClose}>
      <form
        noValidate
        onSubmit={(e) => void submit(e)}
        style={{ display: "grid", gap: 14, marginTop: 12 }}
      >
        {error && <Notice tone="error">{error}</Notice>}
        <div>
          <label className="fl" htmlFor="resource-link-title">
            {t("webCoachTools:resources.name")}
          </label>
          <input
            id="resource-link-title"
            className="fld"
            maxLength={RESOURCE_TITLE_MAX}
            aria-invalid={!!errors.title}
            aria-describedby={
              errors.title ? "resource-link-title-err" : undefined
            }
            {...form.register("title")}
          />
          <FieldError
            id="resource-link-title-err"
            message={errors.title?.message}
          />
        </div>
        <div>
          <label className="fl" htmlFor="resource-link-url">
            {t("webCoachTools:resources.link")}
          </label>
          <input
            id="resource-link-url"
            className="fld"
            type="url"
            inputMode="url"
            placeholder={t("webCoachTools:resources.urlPlaceholder")}
            maxLength={RESOURCE_URL_MAX}
            aria-invalid={!!errors.url}
            aria-describedby={errors.url ? "resource-link-url-err" : undefined}
            {...form.register("url")}
          />
          <FieldError
            id="resource-link-url-err"
            message={errors.url?.message}
          />
        </div>
        {hint && <span className="hint">{hint}</span>}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" className="btn sm ghost" onClick={onClose}>
            {t("common:cancel")}
          </button>
          <button type="submit" className="btn v sm" disabled={isSubmitting}>
            {isSubmitting
              ? t("webCoachTools:resources.adding")
              : t("webCoachTools:resources.addLink")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function UploadDialog({
  onSave,
  onClose,
  offline,
  hint,
}: {
  onSave: (values: UploadFormValues, keys: ResourceKeys) => Promise<void>;
  onClose: () => void;
  offline: boolean;
  hint?: string;
}) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  // Same keys on every Save for the chosen file; a new file gets new ones.
  const [keys, setKeys] = useState<ResourceKeys>(newResourceKeys);
  const form = useForm<UploadFormValues>({
    resolver: uploadResolver,
    defaultValues: { title: "", file: null },
  });
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await onSave(values, keys);
    } catch (e) {
      if (applyServerErrors(e, form.setError, uploadServerFields())) return;
      setError(
        resourceError(e, null, t("webCoachTools:resources.uploadFailed")),
      );
    }
  });

  return (
    <Dialog title={t("webCoachTools:resources.uploadTitle")} onClose={onClose}>
      <form
        noValidate
        onSubmit={(e) => void submit(e)}
        style={{ display: "grid", gap: 14, marginTop: 12 }}
      >
        {offline && (
          <Notice tone="info">
            {t("webCoachTools:resources.uploadOffline")}
          </Notice>
        )}
        {error && <Notice tone="error">{error}</Notice>}
        <div>
          <label className="fl" htmlFor="resource-file">
            {t("webCoachTools:resources.file")}
          </label>
          <input
            id="resource-file"
            className="fld"
            type="file"
            accept={RESOURCE_FILE_ACCEPT}
            style={{ paddingTop: 10 }}
            aria-invalid={!!errors.file}
            aria-describedby="resource-file-hint"
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              if (file !== form.getValues("file")) {
                setKeys(newResourceKeys());
              }
              form.setValue("file", file, { shouldValidate: true });
              if (file && !form.getValues("title").trim()) {
                form.setValue("title", titleFromFileName(file.name));
              }
            }}
          />
          <span className="hint" id="resource-file-hint">
            {t("webCoachTools:resources.fileRules")}
          </span>
          <FieldError id="resource-file-err" message={errors.file?.message} />
        </div>
        <div>
          <label className="fl" htmlFor="resource-file-title">
            {t("webCoachTools:resources.name")}
          </label>
          <input
            id="resource-file-title"
            className="fld"
            maxLength={RESOURCE_TITLE_MAX}
            aria-invalid={!!errors.title}
            aria-describedby={
              errors.title ? "resource-file-title-err" : undefined
            }
            {...form.register("title")}
          />
          <FieldError
            id="resource-file-title-err"
            message={errors.title?.message}
          />
        </div>
        {hint && <span className="hint">{hint}</span>}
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
              ? t("webCoachTools:resources.uploading")
              : t("webCoachTools:resources.upload")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
