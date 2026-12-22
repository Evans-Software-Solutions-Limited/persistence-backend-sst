import { TogetherScannerPresenter } from "@/ui/presenters/TogetherScannerPresenter";
import { CameraView, useCameraPermissions } from "expo-camera";
import QRCode from "react-native-qrcode-svg";
import * as Clipboard from "expo-clipboard";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState, Share } from "react-native";
import { View } from "@tamagui/core";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useOnePhoneSharing } from "@/ui/hooks/useOnePhoneSharing";
import { usePartnerRequests } from "@/state/partner-requests";
import {
  TogetherPartnersPresenter,
  type PartnerRow,
} from "@/ui/presenters/TogetherPartnersPresenter";
import type {
  TogetherSocialApi,
  SocialRelationship,
  TemplateOffer,
} from "@/domain/ports/togetherSocial.port";
import type { CloudResult } from "@/domain/ports/togetherCloud.port";

/** Delay before the single automatic retry of a transient cold-start load failure. */
export const TRANSIENT_RETRY_MS = 4_000;

/** A keyed account boundary removes rendered personal data immediately on account changes. */
export function TogetherPartnersContainer({
  header,
  embedded = false,
  onRefresh,
}: { header?: ReactNode; embedded?: boolean; onRefresh?: () => void } = {}) {
  const { api, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const boundary = useRef(0);
  const active = useRef({ userId, api: api.togetherSocial });
  if (
    active.current.userId !== userId ||
    active.current.api !== api.togetherSocial
  ) {
    active.current = { userId, api: api.togetherSocial };
    boundary.current++;
  }
  const scope = active.current;
  return (
    <PartnersAccount
      key={`${userId ?? "signed-out"}:${boundary.current}`}
      header={header}
      embedded={embedded}
      onRefreshHub={onRefresh}
      ownName={
        userId
          ? storage
              .getCachedProfilePage(userId)
              ?.payload.profile.fullName?.trim() ||
            storage
              .getCachedProfilePage(userId)
              ?.payload.profile.username?.trim()
          : undefined
      }
      userId={userId}
      api={api.togetherSocial}
      current={() => active.current === scope}
    />
  );
}
function PartnersAccount({
  userId,
  api,
  current,
  header,
  embedded,
  ownName,
  onRefreshHub,
}: {
  userId: string | null;
  api: TogetherSocialApi | undefined;
  current(): boolean;
  header?: ReactNode;
  embedded?: boolean;
  ownName?: string;
  onRefreshHub?: () => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  // `?code=1` (the hub's My code button, PER-60) opens the code sheet on arrival.
  const params = useLocalSearchParams<{ code?: string }>();
  const [codeVisible, setCodeVisible] = useState(params.code === "1");
  const [code, setCode] = useState(""),
    [ownCode, setOwnCode] = useState<{
      code: string;
      expiresAt: string;
    } | null>(null),
    [scanning, setScanning] = useState(false);
  const focused = useRef(false);
  const reloadRef = useRef<() => Promise<void>>(async () => {});
  const scanGeneration = useRef(0),
    scanned = useRef(false),
    // Android's camera permission dialog sends the app to "background";
    // closing the scanner then cancelled the very scan being granted.
    permissionPending = useRef(false);
  // A cold start races the auth bootstrap and the first reachability probe, so
  // an automatic load can fail transiently while the device is online. One
  // bounded retry absorbs that; a second failure, or a user pull, surfaces.
  const transientFailures = useRef(0),
    retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const generation = scanGeneration;
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active" && focused.current) void reloadRef.current();
      if (state === "background" && !permissionPending.current) {
        scanGeneration.current++;
        setScanning(false);
      }
    });
    return () => {
      generation.current++;
      listener.remove();
      clearTimeout(retryTimer.current);
    };
  }, []);
  const mounted = useRef(false),
    lock = useRef(false),
    searchVersion = useRef(0);
  const [tab, setTab] = useState("Partners"),
    [query, setQuery] = useState("");
  const [friends, setFriends] = useState<PartnerRow[]>([]),
    [requests, setRequests] = useState<PartnerRow[]>([]),
    [results, setResults] = useState<PartnerRow[]>([]),
    [offers, setOffers] = useState<TemplateOffer[]>([]);
  const [reporting, setReporting] = useState(false);
  const [selected, setSelected] = useState<PartnerRow | null>(null),
    [selectedOffer, setSelectedOffer] = useState<TemplateOffer | null>(null);
  const [discoverable, setDiscoverable] = useState<boolean | null>(null),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(false),
    [refreshing, setRefreshing] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const live = () => mounted.current && current();
  const row = (r: SocialRelationship): PartnerRow => ({
    userId: r.userId === userId ? r.friendId : r.userId,
    displayName: r.person?.displayName ?? null,
    avatarUrl: r.person?.avatarUrl ?? null,
    requestId: r.id,
    outgoing: r.initiatedBy === userId,
  });
  async function unwrap<T>(promise: CloudResult<T>): Promise<T> {
    const result = await promise;
    if (!result.ok) throw result.error;
    return result.value;
  }
  async function load(pull = false) {
    if (!api || !userId || !live() || lock.current) return;
    lock.current = true;
    setLoading(true);
    if (pull) setRefreshing(true);
    setError("");
    try {
      // Read complete bounded server pages, never silently presenting the first page as the whole list.
      const pages = async <T,>(
        read: (
          cursor?: string,
        ) => CloudResult<{ data: T[]; nextCursor: string | null }>,
      ) => {
        const values: T[] = [];
        let cursor: string | undefined;
        const seen = new Set<string>();
        do {
          const page = await unwrap(read(cursor));
          if (!live()) return [];
          values.push(...page.data);
          if (page.nextCursor) {
            if (seen.has(page.nextCursor) || seen.size >= 100)
              throw new Error("pagination");
            seen.add(page.nextCursor);
          }
          cursor = page.nextCursor ?? undefined;
        } while (cursor);
        return values;
      };
      const [f, r, o, profile] = await Promise.all([
        pages(api.friends.bind(api)),
        pages(api.requests.bind(api)),
        pages(api.offers.bind(api)),
        unwrap(api.getProfile()),
      ]);
      if (!live()) return;
      const partners = f.map(row);
      const pending = r
        .filter((request) => request.status === "pending")
        .map(row)
        .filter(
          (request) =>
            !partners.some((partner) => partner.userId === request.userId),
        );
      setFriends(partners);
      setRequests(pending);
      setNotice((value) =>
        value === "Training partner invitation sent." &&
        !pending.some((request) => request.outgoing)
          ? ""
          : value,
      );
      setOffers(o.filter((x) => !x.revoked && x.recipientId === userId));
      setDiscoverable(profile.discoverable);
      transientFailures.current = 0;
    } catch (failure) {
      if (!live()) return;
      const { code, status } = (failure ?? {}) as {
        code?: unknown;
        status?: unknown;
      };
      // Cold start fires many requests at once; the API edge answers the
      // overflow with 503 before the handler runs, so a 5xx is retried once.
      const transient =
        code === "unauthorized" ||
        code === "network" ||
        code === "timeout" ||
        (code === "server" && typeof status === "number" && status >= 500);
      if (!pull && transient && transientFailures.current === 0) {
        transientFailures.current = 1;
        clearTimeout(retryTimer.current);
        retryTimer.current = setTimeout(() => {
          retryTimer.current = undefined;
          if (live() && focused.current) void reloadRef.current();
        }, TRANSIENT_RETRY_MS);
      } else
        setError(
          "Could not refresh training partners. Connect to the internet and try again.",
        );
    } finally {
      if (live()) {
        lock.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    }
  }
  reloadRef.current = load;
  // PER-254: while this person's own QR shows, someone may be scanning it.
  const qrShowing = codeVisible && ownCode !== null;
  useEffect(() => {
    if (!qrShowing) return;
    usePartnerRequests.getState().setOwnQrVisible(true);
    return () => usePartnerRequests.getState().setOwnQrVisible(false);
  }, [qrShowing]);
  // A request answered from its sheet changes both lists.
  const answered = usePartnerRequests((s) => s.revision);
  const seenAnswered = useRef(answered);
  useEffect(() => {
    if (seenAnswered.current === answered) return;
    seenAnswered.current = answered;
    void reloadRef.current();
  }, [answered]);
  const sharing = useOnePhoneSharing();
  useEffect(() => {
    mounted.current = true;
    const version = searchVersion;

    return () => {
      mounted.current = false;
      version.current++;
    };
  }, [api, userId]);
  // The keyed account boundary remounts this component when api or userId change.
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      void reloadRef.current();
      return () => {
        focused.current = false;
      };
    }, []),
  );
  // Arriving from the hub's My code button: once the first load has released
  // the mutation lock, prepare the code the way the button would, so the open
  // sheet is not left on "Preparing".
  const [codeRequested, setCodeRequested] = useState(params.code === "1");
  useEffect(() => {
    if (!codeRequested || loading || lock.current || !api || !userId) return;
    setCodeRequested(false);
    void mutate(
      "person-code",
      (key) => api.personCode(key),
      "Your code is ready.",
      (value) => setOwnCode(value as { code: string; expiresAt: string }),
    );
    // `mutate` is a stable component-scope function declaration.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codeRequested, loading, api, userId]);
  async function mutate(
    action: string,
    run: (key: string) => CloudResult<unknown>,
    success: string,
    accept?: (value: unknown) => void,
  ) {
    if (!api || !userId || !live() || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    const storageKey = `together.social.retry.v1:${userId}:${action}`;
    try {
      let key = await AsyncStorage.getItem(storageKey);
      if (!live()) return;
      if (!key) {
        key = randomUUID();
        await AsyncStorage.setItem(storageKey, key);
      }
      if (!live()) return;
      const result = await unwrap(run(key));
      // Remove only our account's completed command. Ambiguous failures retain its key for retry.
      await AsyncStorage.removeItem(storageKey);
      if (!live()) return;
      accept?.(result);
      setNotice(success);
      setSelected(null);
      setSelectedOffer(null);
      setResults([]);
      lock.current = false;
      await load();
    } catch {
      if (live())
        setError(
          "Could not confirm that change. Connect and retry the same action to check safely.",
        );
    } finally {
      if (live()) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  async function search() {
    if (!api || !userId || !live() || lock.current || query.trim().length < 2)
      return;
    const version = ++searchVersion.current;
    const term = query.trim();
    lock.current = true;
    setBusy(true);
    setError("");
    setResults([]);
    try {
      const result = await unwrap(api.people(term));
      if (live() && version === searchVersion.current) {
        setResults(result.data.filter((p) => p.userId !== userId));
        setNotice(
          result.data.length ? "" : "No findable people match this name.",
        );
        if (result.nextCursor)
          setNotice(
            "Showing the first matches. Refine the name to find your partner.",
          );
      }
    } catch {
      if (live() && version === searchVersion.current)
        setError(
          "Search is unavailable. Connect to the internet and try again.",
        );
    } finally {
      if (live()) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  async function resolveCode(value = code) {
    if (!api || !userId || !live() || lock.current) return;
    const normalized = value.trim();
    if (!/^[A-Za-z0-9_-]{32}$/.test(normalized)) {
      setError("That is not a partner code.");
      return;
    }
    const version = ++searchVersion.current;
    lock.current = true;
    setBusy(true);
    setError("");
    setResults([]);
    try {
      const person = await unwrap(api.resolvePersonCode(normalized));
      if (live() && version === searchVersion.current)
        setResults([{ ...person, personCode: normalized }]);
    } catch {
      if (live() && version === searchVersion.current)
        setError(
          "This code is unavailable or expired. Ask your partner for a new code.",
        );
    } finally {
      if (live()) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  async function scan() {
    if (!live() || !api || !userId) return;
    const generation = ++scanGeneration.current;
    try {
      let result = permission;
      if (!result?.granted) {
        permissionPending.current = true;
        try {
          result = await requestPermission();
        } finally {
          permissionPending.current = false;
        }
      }
      if (!live() || generation !== scanGeneration.current) return;
      if (!result.granted) {
        setError(
          "Camera permission is unavailable. Paste the partner code instead.",
        );
        return;
      }
      scanned.current = false;
      setScanning(true);
    } catch {
      if (live())
        setError("Camera is unavailable. Paste the partner code instead.");
    }
  }
  const available = !!api && !!userId;
  return (
    <TogetherPartnersPresenter
      header={header}
      embedded={embedded}
      ownName={ownName}
      onEditProfile={() => router.push("/(app)/profile/edit" as never)}
      codeVisible={codeVisible}
      onCloseCode={() => setCodeVisible(false)}
      onShowCode={() => {
        setCodeVisible(true);
        if (!ownCode)
          void mutate(
            "person-code",
            (key) => api!.personCode(key),
            "Your code is ready.",
            (value) => setOwnCode(value as { code: string; expiresAt: string }),
          );
      }}
      code={code}
      ownCode={ownCode}
      onCode={(value) => {
        setCode(value);
        searchVersion.current++;
        setResults([]);
      }}
      onResolve={() => void resolveCode()}
      onNewCode={() =>
        void mutate(
          "person-code",
          (key) => api!.personCode(key),
          "Your new code is ready. Previous codes no longer work.",
          (value) => setOwnCode(value as { code: string; expiresAt: string }),
        )
      }
      onCopyCode={() => {
        if (ownCode && live())
          void Clipboard.setStringAsync(ownCode.code).catch(() => {
            if (live()) setError("Could not copy the code.");
          });
      }}
      onShareCode={() => {
        if (ownCode && live())
          void Share.share({ message: ownCode.code }).catch(() => {
            if (live()) setError("Could not share the code. Copy it instead.");
          });
      }}
      onScan={() => void scan()}
      qr={
        ownCode ? (
          <View
            padding={10}
            backgroundColor="white"
            alignSelf="center"
            borderRadius={14}
          >
            <QRCode value={ownCode.code} size={152} />
          </View>
        ) : undefined
      }
      onCancelScan={() => {
        scanGeneration.current++;
        setScanning(false);
      }}
      scanner={
        scanning ? (
          <TogetherScannerPresenter
            onCancel={() => {
              scanGeneration.current++;
              setScanning(false);
            }}
            camera={
              <CameraView
                testID="partner-code-camera"
                style={{ flex: 1, width: "100%" }}
                barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                onBarcodeScanned={({ data }) => {
                  if (scanned.current || !live()) return;
                  scanned.current = true;
                  setScanning(false);
                  setCode(data);
                  void resolveCode(data);
                }}
              />
            }
          />
        ) : undefined
      }
      tab={tab}
      query={query}
      busy={busy || loading}
      loading={loading}
      refreshing={refreshing}
      available={available}
      error={
        !userId
          ? "Sign in to manage training partners."
          : !api
            ? "Training partners are unavailable in this app version."
            : error
      }
      notice={notice}
      friends={friends}
      requests={requests}
      results={results}
      offers={offers}
      reporting={reporting}
      onReporting={setReporting}
      selected={selected}
      onePhone={
        selected && sharing.settings
          ? {
              muted:
                sharing.settings.muted.find(
                  (m) => m.person.userId === selected.userId,
                ) ?? null,
              numbers:
                sharing.permissions?.find(
                  (row) => row.person.userId === selected.userId,
                ) ?? null,
              busy: sharing.busy,
              notice: sharing.notice,
              onMute: (muted) => sharing.setMuted(selected, muted),
              onNumbers: (allowed) =>
                sharing.setPreviousNumbers(selected, allowed),
            }
          : undefined
      }
      selectedOffer={selectedOffer}
      discoverable={discoverable}
      onTab={(value) => {
        scanGeneration.current++;
        setScanning(false);
        setTab(value);
        searchVersion.current++;
        setResults([]);
        setNotice("");
      }}
      onQuery={(value) => {
        setQuery(value);
        searchVersion.current++;
        setResults([]);
        setNotice("");
      }}
      onSearch={() => void search()}
      onRefresh={() => {
        onRefreshHub?.();
        void load(true);
      }}
      onBack={() => router.back()}
      onSelect={(value) => {
        setReporting(false);
        setSelected(value);
      }}
      onRequest={(id) =>
        void mutate(
          `request:${id}`,
          (key) =>
            api!.request(
              key,
              id,
              results.find((p) => p.userId === id)?.personCode,
            ),
          "Training partner invitation sent.",
        )
      }
      onDecide={(id, decision) =>
        void mutate(
          `decide:${id}:${decision}`,
          (key) => api!.decide(key, id, decision),
          decision === "accept"
            ? "Training partner accepted."
            : "Invitation declined.",
        )
      }
      onRemove={(id) =>
        void mutate(
          `remove:${id}`,
          (key) => api!.remove(key, id),
          "Training partner removed.",
        )
      }
      onBlock={(id) =>
        void mutate(
          `block:${id}`,
          (key) => api!.block(key, id, true),
          "Account blocked.",
        )
      }
      onReport={(id, reason) =>
        void mutate(
          `report:${id}:${reason}`,
          (key) =>
            api!.report(key, {
              subjectUserId: id,
              context: "together",
              reason,
            }),
          "Report sent privately to the Persistence team.",
        )
      }
      onDiscoverable={(value) =>
        void mutate(
          `profile:${value}`,
          (key) => api!.profile(key, value),
          value
            ? "People can find you by name."
            : "You are hidden from name search.",
        )
      }
      onOffer={setSelectedOffer}
      onCopy={(id) => {
        if (
          offers.some((o) => o.id === id && !o.revoked) &&
          selectedOffer?.id === id
        )
          void mutate(
            `copy:${id}`,
            (key) => api!.copy(key, id),
            "Independent workout copy saved.",
          );
      }}
    />
  );
}
