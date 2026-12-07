import { useState } from "react";
import { useForm } from "react-hook-form";
import { applyServerErrors } from "@/lib/form";
import { newIdempotencyKey } from "../api/coachApi";
import type { CoachResource } from "../api/types";
import {
  LINK_SERVER_FIELDS,
  RESOURCE_FILE_ACCEPT,
  RESOURCE_TITLE_MAX,
  RESOURCE_URL_MAX,
  UPLOAD_SERVER_FIELDS,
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
    return "This resource was changed somewhere else. We loaded the latest version: try again to replace it.";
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
      if (applyServerErrors(e, form.setError, UPLOAD_SERVER_FIELDS)) return;
      setError(bannerFor(e, "We couldn't replace that file."));
    }
  });
  return (
    <Dialog title={`Replace ${resource.title}`} onClose={onClose}>
      <form
        noValidate
        onSubmit={(e) => void submit(e)}
        style={{ display: "grid", gap: 14, marginTop: 12 }}
      >
        <p className="sub" style={{ margin: 0 }}>
          Everyone it's shared with gets the new file.
        </p>
        {offline && (
          <Notice tone="info">
            Uploading needs a connection. You can replace it once you're back
            online.
          </Notice>
        )}
        {error && <Notice tone="error">{error}</Notice>}
        <div>
          <label className="fl" htmlFor="replace-file">
            New file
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
          <span className="hint">PDF, JPEG or PNG, up to 25 MB.</span>
          {errors.file?.message && (
            <span className="err">{errors.file.message}</span>
          )}
        </div>
        <div>
          <label className="fl" htmlFor="replace-file-title">
            Name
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
            Cancel
          </button>
          <button
            type="submit"
            className="btn v sm"
            disabled={isSubmitting || offline}
          >
            {isSubmitting ? "Replacing…" : "Replace file"}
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
      if (applyServerErrors(e, form.setError, LINK_SERVER_FIELDS)) return;
      setError(bannerFor(e, "We couldn't change that link."));
    }
  });
  return (
    <Dialog title={`Replace ${resource.title}`} onClose={onClose}>
      <form
        noValidate
        onSubmit={(e) => void submit(e)}
        style={{ display: "grid", gap: 14, marginTop: 12 }}
      >
        <p className="sub" style={{ margin: 0 }}>
          Everyone it's shared with gets the new link.
        </p>
        {error && <Notice tone="error">{error}</Notice>}
        <div>
          <label className="fl" htmlFor="replace-link-url">
            Link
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
            Name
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
            Cancel
          </button>
          <button type="submit" className="btn v sm" disabled={isSubmitting}>
            {isSubmitting ? "Saving…" : "Replace link"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
