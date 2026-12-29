import Constants from "expo-constants";
import * as Linking from "expo-linking";

import {
  PARTNER_LINK_PATH,
  partnerWebLink,
} from "@/domain/services/partnerLink";

/**
 * The link somebody sends to become training partners: the site's, which any
 * messenger makes tappable, or this build's own-scheme link where it has no
 * site. Both open Training partners with that person found.
 */
export function partnerInviteLink(code: string): string {
  const configured = Constants.expoConfig?.scheme;
  const scheme = Array.isArray(configured) ? configured[0] : configured;
  return (
    partnerWebLink(scheme, code) ??
    Linking.createURL(PARTNER_LINK_PATH, { queryParams: { code } })
  );
}
