import { create } from "zustand";

/**
 * The seam between the Together screens and the partner request sheet (PER-254,
 * canvas P0). A screen says when this person's own QR is showing, which is when
 * someone may be about to scan it; `revision` tells open partner lists that a
 * request was answered from the sheet.
 */
export interface PartnerRequestsState {
  ownQrVisible: boolean;
  revision: number;
  setOwnQrVisible: (visible: boolean) => void;
  answered: () => void;
}

export const usePartnerRequests = create<PartnerRequestsState>((set) => ({
  ownQrVisible: false,
  revision: 0,
  setOwnQrVisible: (ownQrVisible) => set({ ownQrVisible }),
  answered: () => set((state) => ({ revision: state.revision + 1 })),
}));
