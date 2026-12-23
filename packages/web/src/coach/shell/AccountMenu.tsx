import { useEffect, useRef, type KeyboardEvent } from "react";
import { Link } from "react-router";
import type { Language } from "@persistence/i18n";
import { useT } from "@/lib/useT";
import { IconCheck } from "../ui/icons";
import { Avatar } from "../ui/parts";

export interface AccountMenuProps {
  name: string;
  initials: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  billingHref: string;
  languages: readonly Language[];
  selected: Language;
  onChoose: (language: Language) => void;
  error: string | null;
  onSignOut: () => void;
}

/** The coach's name at the foot of the rail, and its menu (canvas W2). */
export function AccountMenu({
  name,
  initials,
  open,
  onOpenChange,
  billingHref,
  languages,
  selected,
  onChoose,
  error,
  onSignOut,
}: AccountMenuProps) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const items = () =>
    Array.from(
      root.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [],
    );

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus();
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) onOpenChange(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open, onOpenChange]);

  const close = () => {
    onOpenChange(false);
    button.current?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") return close();
    if (e.key === "Tab") return onOpenChange(false);
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to =
      e.key === "ArrowDown"
        ? (at + 1) % all.length
        : e.key === "ArrowUp"
          ? (at - 1 + all.length) % all.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? all.length - 1
              : null;
    if (to === null) return;
    e.preventDefault();
    all[to]?.focus();
  };
  const subs: Record<Language, string> = {
    en: t("account:language.englishSub"),
    de: t("account:language.germanSub"),
  };

  return (
    <div className="coach-account" ref={root}>
      {open && (
        <div
          className="coach-account-menu"
          role="menu"
          tabIndex={-1}
          aria-label={t("webCoach:menu.label")}
          onKeyDown={onKeyDown}
        >
          <Link role="menuitem" tabIndex={-1} to="/coach/you" onClick={close}>
            {t("webCoach:menu.settings")}
          </Link>
          <a role="menuitem" tabIndex={-1} href={billingHref}>
            {t("webCoach:menu.billing")}
          </a>
          <hr />
          <div role="group" aria-label={t("language.title")}>
            <div className="heading" aria-hidden="true">
              {t("language.title")}
            </div>
            {languages.map((language) => (
              <button
                key={language}
                type="button"
                role="menuitemradio"
                tabIndex={-1}
                aria-checked={language === selected}
                onClick={() => onChoose(language)}
              >
                {t(`language.${language}`)}
                <small>{subs[language]}</small>
                {language === selected && <IconCheck size={16} />}
              </button>
            ))}
          </div>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <hr />
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className="danger"
            onClick={onSignOut}
          >
            {t("account:signOut.action")}
          </button>
        </div>
      )}
      <button
        ref={button}
        type="button"
        className="coach-me"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
      >
        <Avatar initials={initials} size={32} />
        <span className="name">{name}</span>
      </button>
    </div>
  );
}
