import type { UseFormRegisterReturn } from "react-hook-form";
import { Dialog, Notice } from "../ui/parts";
import { NAME_MAX } from "./profileForm";

/**
 * C9a "Edit profile" on the web: the coach's name, the one profile field the
 * web can edit (no bio or specialties are stored, and avatar upload is in
 * the app). Presenter; `YouContainer` owns the form.
 */
export interface EditProfileDialogProps {
  name: UseFormRegisterReturn<"fullName">;
  nameError: string | null;
  error: string | null;
  busy: boolean;
  onSubmit: () => void;
  onClose: () => void;
}

export function EditProfileDialog(p: EditProfileDialogProps) {
  return (
    <Dialog title="Edit profile" onClose={p.onClose}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          p.onSubmit();
        }}
        style={{ display: "flex", flexDirection: "column", gap: 12 }}
      >
        <div>
          <label className="fl" htmlFor="yo-full-name">
            Name
          </label>
          <input
            id="yo-full-name"
            className="fld"
            autoComplete="name"
            maxLength={NAME_MAX}
            disabled={p.busy}
            aria-invalid={!!p.nameError}
            aria-describedby={p.nameError ? "yo-full-name-err" : undefined}
            {...p.name}
          />
          {p.nameError && (
            <span className="err" id="yo-full-name-err">
              {p.nameError}
            </span>
          )}
        </div>
        <p className="hint" style={{ margin: 0 }}>
          Clients see your name on invites, messages and programmes. Change your
          photo in the Persistence app.
        </p>
        {p.error && <Notice tone="error">{p.error}</Notice>}
        <div className="footer-bar">
          <button
            type="button"
            className="btn ghost sm"
            disabled={p.busy}
            onClick={p.onClose}
          >
            Cancel
          </button>
          <button type="submit" className="btn v sm" disabled={p.busy}>
            {p.busy ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
