import { create } from "zustand";

export interface PartnerRequestOffer {
  requestId: string;
  name: string;
  avatarUrl: string | null;
  /** Sent in the last few minutes: "Just now" on the sheet. */
  justNow: boolean;
}

export interface PartnerRequestSheetState {
  offer: PartnerRequestOffer | null;
  busy: boolean;
  failed: boolean;
  onAccept(): void;
  onNotNow(): void;
}

/**
 * The seam between the Together screens and the partner request sheet (PER-254,
 * canvas P0). A screen says when this person's own QR is showing, which is when
 * someone may be about to scan it; `revision` tells open partner lists that a
 * request was answered from the sheet.
 */
export interface PartnerRequestsState {
  ownQrVisible: boolean;
  /**
   * What the sheet shows when a workout is open and this person's own QR is
   * showing. The screen with the QR draws it then: opened from the workout, that
   * screen is presented over the app's root, where the sheet otherwise lives.
   */
  atQr: PartnerRequestSheetState | null;
  revision: number;
  setOwnQrVisible: (visible: boolean) => void;
  answered: () => void;
}

export const usePartnerRequests = create<PartnerRequestsState>((set) => ({
  ownQrVisible: false,
  atQr: null,
  revision: 0,
  setOwnQrVisible: (ownQrVisible) => set({ ownQrVisible }),
  answered: () => set((state) => ({ revision: state.revision + 1 })),
}));
