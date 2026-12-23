import { useMemo, useRef, useState } from "react";
import { Share } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as Linking from "expo-linking";
import { CameraView } from "expo-camera";
import { randomUUID } from "expo-crypto";
import QRCode from "react-native-qrcode-svg";
import { startSessionCommand } from "@/application/commands/session";
import {
  activePartners,
  choosePartners,
  MAX_ONE_PHONE_PARTNERS,
  startOnePhone,
  type OnePhoneContact,
  type OnePhonePerson,
} from "@/domain/services/onePhoneSession";
import { PARTNER_LINK_PATH } from "@/domain/services/partnerLink";
import { useOnePhoneSessionStore } from "@/state/one-phone-session";
import { useAddPartner } from "@/ui/hooks/useAddPartner";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useOnePhoneContacts } from "@/ui/hooks/useOnePhoneContacts";
import { useTogetherGate } from "@/ui/hooks/useTogetherGate";
import { useTogetherToast } from "@/ui/hooks/useTogetherToast";
import { useWorkouts } from "@/ui/hooks/useWorkouts";
import { useLeaveAfterSave } from "@/ui/hooks/useLeaveAfterSave";
import { personNames } from "@/ui/presenters/onePhone/onePhoneCopy";
import {
  AddPartnerSheet,
  PickPartnersPresenter,
} from "@/ui/presenters/onePhone/PickPartnersPresenter";
import { TogetherScannerPresenter } from "@/ui/presenters/TogetherScannerPresenter";
import { OwnQrRequestSheet } from "./OwnQrRequestSheet";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

const startFailed = () => t("together:error.start");

/** Canvas A2–A7: pick up to three partners, then start. Also reached from "Partners" while logging. */
export function OnePhonePartnersContainer() {
  const t = useT();
  const userId = useAuth().session?.userId ?? null;
  return userId ? <PickPartners key={userId} userId={userId} /> : null;
}

function PickPartners({ userId }: { userId: string }) {
  const { storage } = useAdapters();
  const { workoutId } = useLocalSearchParams<{ workoutId?: string }>();
  const gate = useTogetherGate();
  const workouts = useWorkouts();
  const list = useOnePhoneContacts(userId);
  const { contacts } = list;
  const active = storage.getActiveSession(userId);
  const stored = useOnePhoneSessionStore((s) =>
    s.userId === userId && s.ready ? s.live : null,
  );
  const live =
    stored && active && stored.localSessionId === active.id ? stored : null;
  const [picked, setPicked] = useState<OnePhoneContact[] | null>(null);
  const known = list.state === "ready";
  // Changing partners mid-workout starts from who is in it now. Someone who
  // can no longer be logged for leaves the list and the choice.
  const chosen = useMemo(() => {
    const all = picked ?? (live ? activePartners(live) : []);
    return known
      ? all.filter((c) => contacts.some((x) => x.userId === c.userId))
      : all;
  }, [picked, live, known, contacts]);
  const chosenNow = useRef(chosen);
  chosenNow.current = chosen;
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [toast, showToast] = useTogetherToast();
  const [toastKind, setToastKind] = useState<"sent" | "accepted">("sent");
  const starting = useRef(false);
  const [busy, setBusy] = useState(false);

  const accepted = (person: OnePhonePerson) => {
    const { first } = personNames(person.displayName);
    setToastKind("accepted");
    showToast(t("together:partners.toast.accepted", { name: first }));
    const contact = useOnePhoneSessionStore
      .getState()
      .contacts.find((c) => c.userId === person.userId);
    const now = chosenNow.current;
    if (
      contact &&
      now.length < MAX_ONE_PHONE_PARTNERS &&
      !now.some((c) => c.userId === contact.userId)
    )
      setPicked([...now, contact]);
  };
  const add = useAddPartner({
    userId,
    partners: list.partners,
    refresh: list.refresh,
    onInvited: (person) => {
      setToastKind("sent");
      showToast(
        t("together:partners.toast.sent", {
          name: personNames(person.displayName).full,
        }),
      );
    },
    onAccepted: accepted,
  });

  const workout = useMemo(
    () =>
      [
        ...workouts.mine.workouts,
        ...workouts.assigned.workouts,
        ...workouts.default.workouts,
      ].find((w) => w.id === workoutId),
    [
      workouts.mine.workouts,
      workouts.assigned.workouts,
      workouts.default.workouts,
      workoutId,
    ],
  );
  /** The athlete's own workout, started now or already open. */
  const openWorkout = () => {
    const open = storage.getActiveSession(userId);
    if (open)
      return open.together || open.withClient || open.retrospectiveCompletedAt
        ? null
        : open;
    if (!workout) return null;
    const result = startSessionCommand(
      { storage, userId, generateId: randomUUID },
      { workout },
    );
    return result.ok ? result.value : null;
  };
  const toWorkout = () => router.replace("/(app)/session" as never);
  const leaveAfterSave = useLeaveAfterSave();
  const start = async () => {
    if (starting.current || !chosen.length) return;
    const store = useOnePhoneSessionStore.getState();
    // Changing who is here needs no new access; starting does.
    if (!live && !gate.allowed) return setNotice(startFailed());
    starting.current = true;
    setBusy(true);
    try {
      if (live) {
        await store.update(userId, live.localSessionId, (l) =>
          choosePartners(l, chosen, randomUUID),
        );
        leaveAfterSave(() => router.back());
        return;
      }
      if (!list.stored) return setNotice(startFailed());
      const session = openWorkout();
      if (!session) return setNotice(startFailed());
      await store.begin(userId, startOnePhone(session, chosen, randomUUID));
      leaveAfterSave(toWorkout);
    } finally {
      starting.current = false;
      setBusy(false);
    }
  };

  const term = query.trim().toLocaleLowerCase();
  const shown = term
    ? contacts.filter((c) =>
        personNames(c.displayName).full.toLocaleLowerCase().includes(term),
      )
    : contacts;
  const nobody =
    known && !list.partners?.length && !contacts.length && !add.invited.length;
  return (
    <>
      <PickPartnersPresenter
        contacts={shown}
        invited={add.invited}
        selected={chosen}
        empty={nobody}
        loading={list.state === "loading"}
        offline={!list.online}
        query={query}
        onQuery={setQuery}
        onToggle={(contact) => {
          setNotice("");
          setPicked(
            chosen.some((c) => c.userId === contact.userId)
              ? chosen.filter((c) => c.userId !== contact.userId)
              : [...chosen, contact].slice(0, MAX_ONE_PHONE_PARTNERS),
          );
        }}
        onAdd={add.open}
        onStart={() => void start()}
        onAlone={() => {
          if (openWorkout()) toWorkout();
          else setNotice(startFailed());
        }}
        onBack={() => router.back()}
        busy={busy}
        running={!!live}
        notice={
          notice ||
          (list.online && list.state === "failed"
            ? t("together:partners.error.refresh")
            : undefined)
        }
        toast={toast ? { kind: toastKind, message: toast } : null}
      />
      <AddPartnerSheet
        visible={add.visible}
        onClose={add.close}
        busy={add.busy}
        notice={add.notice}
        onScan={() => void add.scan()}
        onShareLink={() => {
          if (add.code)
            void Share.share({
              message: Linking.createURL(PARTNER_LINK_PATH, {
                queryParams: { code: add.code },
              }),
            }).catch(() => undefined);
        }}
        qr={add.code ? <QRCode value={add.code} size={168} /> : undefined}
        scanner={
          add.scanning ? (
            <TogetherScannerPresenter
              onCancel={add.stopScanning}
              camera={
                <CameraView
                  testID="one-phone-camera"
                  style={{ flex: 1, width: "100%" }}
                  barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                  onBarcodeScanned={({ data }) => void add.scanned(data)}
                />
              }
            />
          ) : undefined
        }
      />
      <OwnQrRequestSheet qrShowing={add.qrShowing} />
    </>
  );
}
