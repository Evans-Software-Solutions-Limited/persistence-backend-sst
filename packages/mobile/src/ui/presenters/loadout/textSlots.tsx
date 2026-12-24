import { Fragment, type ReactNode } from "react";

const MARK = "\u0001";

/** Values for `t` that keep a place in the sentence for `fillSlots`. */
export function slots<const Name extends string>(
  ...names: Name[]
): Record<Name, string> {
  return Object.fromEntries(
    names.map((name) => [name, `${MARK}${name}${MARK}`]),
  ) as Record<Name, string>;
}

/**
 * Puts styled text into a whole translated sentence, wherever that language
 * has it:
 *
 * `fillSlots(t("…", slots("gym")), { gym: <Text>…</Text> })`
 */
export function fillSlots(
  text: string,
  nodes: Readonly<Record<string, ReactNode>>,
): ReactNode[] {
  return text
    .split(MARK)
    .map((part, i) => (
      <Fragment key={i}>{i % 2 === 1 ? nodes[part] : part}</Fragment>
    ));
}
