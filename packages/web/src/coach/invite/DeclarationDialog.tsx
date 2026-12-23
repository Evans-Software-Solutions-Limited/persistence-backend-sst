import { t } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import { useForm } from "react-hook-form";
import { schemaResolver } from "@/lib/form";
import { useT } from "@/lib/useT";
import {
  declarationConfirmLabel,
  declarationFootnote,
  declarationIntro,
  declarationPoints,
  declarationTitle,
} from "../lib/declaration";
import { Dialog, Notice } from "../ui/parts";

/** The one rule: the box is ticked (PER-147). */
const declarationSchema = Type.Object({
  confirmed: Type.Literal(true, {
    errorMessage: () => t("webCoach:declaration.tickBox"),
  }),
});
const declarationResolver = schemaResolver<{ confirmed: boolean }>(
  declarationSchema,
);

/** The coach declaration prompt shown before the first invite (D6b). */
export function DeclarationDialog({
  busy,
  error,
  onConfirm,
  onClose,
}: {
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const form = useForm<{ confirmed: boolean }>({
    resolver: declarationResolver,
    defaultValues: { confirmed: false },
  });
  const ticked = form.watch("confirmed");
  return (
    <Dialog title={declarationTitle()} onClose={onClose}>
      <p className="sub" style={{ margin: 0, color: "var(--ink-2)" }}>
        {declarationIntro()}
      </p>
      <ul
        style={{
          margin: 0,
          paddingLeft: 18,
          display: "flex",
          flexDirection: "column",
          gap: 8,
          fontSize: 14,
          lineHeight: "20px",
        }}
      >
        {declarationPoints().map((p, i) => (
          <li key={i}>{p}</li>
        ))}
      </ul>
      <p className="hint" style={{ margin: 0 }}>
        {declarationFootnote()}
      </p>
      <label
        style={{
          display: "flex",
          gap: 10,
          alignItems: "center",
          fontSize: 14,
          minHeight: 44,
        }}
      >
        <input
          type="checkbox"
          checked={ticked}
          onChange={(e) =>
            form.setValue("confirmed", e.target.checked, { shouldDirty: true })
          }
          style={{ width: 20, height: 20, accentColor: "var(--violet)" }}
        />
        {declarationConfirmLabel()}
      </label>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="footer-bar">
        <button type="button" className="btn sm ghost" onClick={onClose}>
          {t("webCoach:declaration.notNow")}
        </button>
        <button
          type="button"
          className="btn v sm"
          disabled={!ticked || busy}
          onClick={() => void form.handleSubmit(() => onConfirm())()}
        >
          {busy
            ? t("webCoach:declaration.confirming")
            : t("webCoach:declaration.confirmContinue")}
        </button>
      </div>
    </Dialog>
  );
}
