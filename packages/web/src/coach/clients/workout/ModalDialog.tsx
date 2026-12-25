import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Dialog } from "../../ui/parts";

const CONTROLS =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]';

/** What Tab reaches: a radio group counts once, at its picked choice. */
function stops(root: HTMLElement): HTMLElement[] {
  const all = [...root.querySelectorAll<HTMLElement>(CONTROLS)];
  return all.filter((el) => {
    if (!(el instanceof HTMLInputElement) || el.type !== "radio") return true;
    if (el.checked) return true;
    return !all.some(
      (o) =>
        o instanceof HTMLInputElement &&
        o.type === "radio" &&
        o.name === el.name &&
        o.checked,
    );
  });
}

/**
 * PER-262: the shared dialog, which also keeps Tab inside and gives focus
 * back to the button that opened it.
 */
export function ModalDialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [opener] = useState(() => document.activeElement);
  useEffect(
    () => () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    },
    [opener],
  );

  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Tab" || !root.current) return;
    const list = stops(root.current);
    const first = list[0];
    const last = list[list.length - 1];
    if (!first || !last) return;
    const at = document.activeElement;
    const inside = at instanceof HTMLElement && list.includes(at);
    if (e.shiftKey ? at === first || !inside : at === last) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
  }

  return (
    <div ref={root} className="cw-modal" onKeyDown={onKeyDown}>
      <Dialog title={title} onClose={onClose}>
        {children}
      </Dialog>
    </div>
  );
}
