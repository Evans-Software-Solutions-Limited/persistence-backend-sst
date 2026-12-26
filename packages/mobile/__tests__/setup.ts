// Jest setup file for mobile package
// Runs after test framework is installed but before tests execute

// Optional native Meta attribution SDK. Production initializes it only after
// explicit consent; Jest has no native FB modules, so expose inert spies.
jest.mock("react-native-fbsdk-next", () => ({
  __esModule: true,
  Settings: {
    initializeSDK: jest.fn(),
    setAdvertiserTrackingEnabled: jest.fn(async () => true),
    setAdvertiserIDCollectionEnabled: jest.fn(),
    setAutoLogAppEventsEnabled: jest.fn(),
  },
  AppEventsLogger: { logEvent: jest.fn() },
}));

// Mock react-native-reanimated
jest.mock("react-native-reanimated", () => {
  const { View, Text, ScrollView } = require("react-native");
  return {
    __esModule: true,
    default: {
      View,
      Text,
      // `ReorderableList` is an Animated.ScrollView, so this has to exist or
      // the whole reorder surface renders `undefined`.
      ScrollView,
      createAnimatedComponent: (component: unknown) => component,
    },
    useSharedValue: (init: unknown) => ({ value: init }),
    useAnimatedStyle: (fn: () => unknown) => fn(),
    useAnimatedProps: (fn: () => unknown) => fn(),
    // SemiCircleSlider port (Phase 3a) calls these — stub them as
    // pass-through so the component can mount in tests. The actual
    // animation behaviour isn't asserted (it's gesture-driven on
    // device); the slider's pure math lives in Constants.ts and is
    // unit-tested separately.
    useDerivedValue: (fn: () => unknown) => ({ value: fn() }),
    // `ReorderableList` keeps the sortable's scroll offset in step with the
    // row space it works in, and drives auto-scroll from it. Neither is
    // observable off-device, so the reaction is registered and never fired,
    // and `scrollTo` is a no-op.
    useAnimatedReaction: (_prepare: unknown, _react: unknown) => undefined,
    scrollTo: () => undefined,
    withSpring: (val: unknown) => val,
    runOnJS:
      <Args extends unknown[], R>(fn: (...args: Args) => R) =>
      (...args: Args) =>
        fn(...args),
    withTiming: (val: number) => val,
    withDelay: (_delay: number, val: number) => val,
    withRepeat: (val: number) => val,
    cancelAnimation: () => undefined,
    interpolate: (val: number) => val,
    // <TabBar> (14-navigation Phase 14.6) interpolates the active accent
    // colour between $primary and $accentTrainer. In tests return the first
    // output stop so the rendered colour is deterministic.
    interpolateColor: (
      _val: number,
      _input: readonly number[],
      output: readonly string[],
    ) => output[0],
    // Bar/Ring (01-design-system) call useReducedMotion to bypass the fill
    // animation; default to false in tests so the animated path is exercised.
    useReducedMotion: () => false,
    Extrapolation: { CLAMP: "clamp" },
    Easing: {
      linear: "linear",
      cubic: "cubic",
      ease: "ease",
      out: () => "easeOut",
      in: () => "easeIn",
      inOut: () => "easeInOut",
      bezier: () => ({ factory: () => "bezier" }),
    },
    FadeIn: {
      duration: () => ({ duration: () => ({}) }),
    },
  };
});

// Use React Native's FormData, as the app does. Expo patches `FormData.prototype`
// when `expo` is first imported; Node's class is shared by every test file in
// the worker, so patching that one broke whichever upload test ran next.
globalThis.FormData =
  require("react-native/Libraries/Network/FormData").default;

// React Native's StatusBar keeps the last `setImmediate` handle it was given and
// clears it on the next change. After a fake-timer test that handle is a fake
// one, and Node's real `clearImmediate` still takes it off its count of pending
// immediates. The count is then wrong for the rest of the file, immediates stop
// firing, and React never re-renders. Only pass on handles Node made.
const nodeClearImmediate = globalThis.clearImmediate;
globalThis.clearImmediate = ((handle?: NodeJS.Immediate) => {
  if (handle && "_destroyed" in handle) nodeClearImmediate(handle);
}) as typeof clearImmediate;

// Mock react-native-gesture-handler — SemiCircleSlider's gesture
// overlay (Phase 3a) imports `Gesture.Pan() / .Tap() / .Race()` and
// `<GestureDetector>`. We render the wrapped child as a plain View
// so the SemiCircleSlider mounts in tests; gesture behaviour isn't
// asserted (it's pixel-driven on device).
jest.mock("react-native-gesture-handler", () => {
  const { View, ScrollView: RNScrollView } = require("react-native");
  const React = require("react");
  const noop = () => undefined;

  /**
   * A chainable gesture stub that remembers its handlers. Gesture
   * recognition itself is only checkable on a device.
   */
  const builder = () => {
    const handlers: Record<string, (...args: unknown[]) => unknown> = {};
    const fn: any = () => fn;
    fn.__mockHandlers = handlers;
    const record =
      (name: string) => (handler: (...args: unknown[]) => unknown) => {
        handlers[name] = handler;
        return fn;
      };
    fn.onStart = record("start");
    fn.onEnd = record("end");
    fn.onFinalize = record("finalize");
    fn.onUpdate = record("update");
    fn.onChange = record("change");
    fn.activateAfterLongPress = () => fn;
    fn.activeOffsetX = () => fn;
    fn.failOffsetY = () => fn;
    fn.minDuration = () => fn;
    fn.maxDuration = () => fn;
    fn.maxDistance = () => fn;
    fn.shouldCancelWhenOutside = () => fn;
    fn.enabled = () => fn;
    fn.numberOfTaps = () => fn;
    fn.averageTouches = () => fn;
    return fn;
  };
  return {
    __esModule: true,
    Gesture: {
      Pan: builder,
      Pinch: builder,
      Tap: builder,
      LongPress: builder,
      Simultaneous: (...gestures: any[]) => gestures[0],
      Race: noop,
    },
    GestureDetector: ({ children }: { children: React.ReactNode }) =>
      React.createElement(View, null, children),
    // Root wrapper used at `app/_layout.tsx` — passthrough so test
    // trees that mount the layout don't have to thread provider
    // boilerplate.
    GestureHandlerRootView: ({ children }: { children: React.ReactNode }) =>
      React.createElement(View, null, children),
    // `ReorderableList` scrolls with Gesture Handler's ScrollView, not RN's,
    // so the pan and the scroll can coordinate (`simultaneousHandlers`).
    ScrollView: RNScrollView,
    LegacyScrollView: RNScrollView,
  };
});

// Mock ReanimatedSwipeable (subpath import) — the Fuel meal-log rows wrap each
// logged entry in a swipe-to-delete Swipeable. The real component pulls native
// reanimated/gesture bindings; in Jest we render the row content AND eagerly
// render the right-actions (the Delete panel) so tests can press Delete without
// driving a real gesture. `close()` is a noop.
jest.mock("react-native-gesture-handler/ReanimatedSwipeable", () => {
  const { View } = require("react-native");
  const React = require("react");
  const Swipeable = ({
    children,
    renderRightActions,
  }: {
    children: React.ReactNode;
    renderRightActions?: (
      progress: unknown,
      translation: unknown,
      methods: { close: () => void },
    ) => React.ReactNode;
  }) =>
    React.createElement(
      View,
      null,
      children,
      renderRightActions
        ? renderRightActions(
            { value: 0 },
            { value: 0 },
            { close: () => undefined },
          )
        : null,
    );
  return { __esModule: true, default: Swipeable };
});

// Mock SemiCircleSlider — the WorkoutRatingPresenter consumes it as
// the rating control. Tests interact with the presenter via the
// per-value `workout-rating-{n}` testIDs the legacy segmented buttons
// exposed; the real slider is gesture-driven and effectively
// untestable in Jest. The mock renders one TouchableOpacity per
// integer in [minValue, maxValue] that fires `onValueChange(n)` so
// the existing test assertions keep working.
//
// SemiCircleSlider's own implementation is exercised by the pure
// `Constants.ts` math tests, not via this mock.
jest.mock("@/ui/components/workouts/SemiCircleSlider", () => {
  const { TouchableOpacity, View } = require("react-native");
  const React = require("react");
  return {
    __esModule: true,
    SemiCircleSlider: ({
      minValue,
      maxValue,
      value,
      onValueChange,
      renderLabel,
    }: {
      minValue: number;
      maxValue: number;
      value: number;
      onValueChange: (n: number) => void;
      renderLabel?: (val: number) => React.ReactNode;
    }) => {
      const buttons = [];
      for (let n = minValue; n <= maxValue; n++) {
        buttons.push(
          React.createElement(TouchableOpacity, {
            key: n,
            testID: `workout-rating-${n}`,
            onPress: () => onValueChange(n),
            accessibilityLabel: `Rate ${n} out of ${maxValue}`,
          }),
        );
      }
      return React.createElement(
        View,
        { testID: "workout-rating-slider" },
        ...buttons,
        renderLabel ? renderLabel(value) : null,
      );
    },
  };
});

// Mock expo-font — the native font loader isn't available in Jest. The app's
// ThemeProvider gates first paint on `useFonts(...)` returning loaded=true
// (01-design-system STORY-002). Returning [true, null] lets every test tree
// that mounts the provider render immediately with the (mocked) Geist faces.
jest.mock("expo-font", () => ({
  __esModule: true,
  useFonts: jest.fn(() => [true, null]),
  loadAsync: jest.fn(async () => undefined),
  isLoaded: jest.fn(() => true),
}));

// Mock @gorhom/bottom-sheet (01-design-system <BottomSheet> primitive). The
// real package pulls native gesture/reanimated bindings; in Jest we render a
// plain View tree so the sheet's header + children mount and can be asserted.
jest.mock("@gorhom/bottom-sheet", () => {
  const { View } = require("react-native");
  const React = require("react");
  const passthrough = (testIdFallback?: string) =>
    function MockSheetPart(props: Record<string, unknown>) {
      return React.createElement(
        View,
        { testID: (props.testID as string) ?? testIdFallback },
        props.children as React.ReactNode,
      );
    };
  const GorhomBottomSheet = React.forwardRef(
    (props: Record<string, unknown>, _ref: unknown) => {
      const backdropComponent = props.backdropComponent;
      const backdrop =
        typeof backdropComponent === "function"
          ? backdropComponent({ animatedIndex: { value: 0 }, style: {} })
          : null;
      return React.createElement(
        View,
        {
          testID: "gorhom-bottom-sheet",
          // Surface `enableDynamicSizing` so a regression is assertable: with
          // dynamic sizing ON, gorhom sizes the sheet to its content and ignores
          // the snap point, which breaks the body's height contract. The mock
          // renders plain Views, so no test can prove the content actually
          // SCROLLS on device — this only pins the configuration.
          enableDynamicSizing: props.enableDynamicSizing,
          // Surface `onClose` so a test can fire it. The real gorhom invokes it
          // for a PROGRAMMATIC close too — including one caused by the app's own
          // state change dropping `visible` — and this mock never calls it on its
          // own. That blind spot is what let a step-clobbering `onClose` ship in
          // Loadout's scan sheet: every exit from the sheet silently reset the
          // flow, and the whole suite stayed green.
          onClose: props.onClose,
          // Surface `onChange` so a test can report the index gorhom settles
          // on (-1 once a close finishes; PER-185 sheet presence).
          onChange: props.onChange,
          // The sheet's own colours, for the light mode checks.
          backgroundStyle: props.backgroundStyle,
          handleIndicatorStyle: props.handleIndicatorStyle,
          // Surface the keyboard config: `adjustResize` on Android makes
          // gorhom skip the keyboard lift entirely under edge-to-edge.
          keyboardBehavior: props.keyboardBehavior,
          android_keyboardInputMode: props.android_keyboardInputMode,
        },
        backdrop,
        props.children as React.ReactNode,
      );
    },
  );
  return {
    __esModule: true,
    default: GorhomBottomSheet,
    BottomSheetModal: GorhomBottomSheet,
    BottomSheetModalProvider: passthrough(),
    BottomSheetView: passthrough(),
    BottomSheetScrollView: passthrough(),
    BottomSheetBackdrop: ({ style, opacity }: Record<string, unknown>) =>
      React.createElement(View, { testID: "gorhom-backdrop", style, opacity }),
    // A distinct component (not RN's TextInput itself) so a test can tell
    // which input the sheet-aware foundation `<TextInput>` chose.
    BottomSheetTextInput: React.forwardRef(function MockBottomSheetTextInput(
      props: Record<string, unknown>,
      ref: unknown,
    ) {
      return React.createElement(require("react-native").TextInput, {
        ...props,
        ref,
      });
    }),
    // No sheet context in tests: the mock sheet renders plain Views. A test
    // that needs the in-sheet branch spies on this.
    useBottomSheetInternal: () => null,
    BottomSheetHandle: passthrough(),
    useBottomSheet: () => ({ expand: jest.fn(), close: jest.fn() }),
    useBottomSheetModal: () => ({ dismiss: jest.fn() }),
  };
});

// react-native-keyboard-controller is native (KeyboardProvider at the app
// root, the foundation KeyboardAvoider / KeyboardAwareScroll wrappers). The
// library ships its own jest mock: its components render as View / ScrollView
// with every prop passed through (so wrapper tests can assert them); hooks
// and KeyboardEvents are jest.fn stubs.
jest.mock("react-native-keyboard-controller", () =>
  require("react-native-keyboard-controller/jest"),
);

// Mock react-native-svg (native module, not available in Jest).
// lucide-react-native imports this as a namespace (`import * as NativeSvg`)
// and renders `NativeSvg.Svg` + PascalCased child tags (Path, Circle, Line,
// Polyline, Polygon, Rect, Ellipse, G, …). A Proxy can't be used here because
// Jest/babel's `_interopRequireWildcard` copies own-enumerable keys, which a
// Proxy doesn't expose — so the namespace must be a plain object that names
// every element lucide (and our own SVG components) may touch.
jest.mock("react-native-svg", () => {
  const { View } = require("react-native");
  const React = require("react");
  // The Svg root maps lucide's `data-testid` onto RN `testID` so icon testIDs
  // stay queryable after the Ionicons -> lucide adoption sweep.
  const Svg = (props: Record<string, unknown>) => {
    const dataTestId = props["data-testid"];
    const testID = (props.testID ?? dataTestId) as string | undefined;
    return React.createElement(
      View,
      { testID },
      props.children as React.ReactNode,
    );
  };
  const elements = [
    "Path",
    "Circle",
    "Ellipse",
    "Line",
    "Polyline",
    "Polygon",
    "Rect",
    "G",
    "Text",
    "TSpan",
    "TextPath",
    "Defs",
    "Use",
    "Symbol",
    "Image",
    "ClipPath",
    "Mask",
    "Marker",
    "Pattern",
    "LinearGradient",
    "RadialGradient",
    "Stop",
    "ForeignObject",
  ];
  const mock: Record<string, unknown> = {
    __esModule: true,
    default: Svg,
    Svg,
  };
  for (const name of elements) {
    mock[name] = View;
  }
  return mock;
});

// Mock expo-linear-gradient (native module, not available in Jest)
jest.mock("expo-linear-gradient", () => {
  const View = require("react-native").View;
  return {
    LinearGradient: View,
  };
});

// Mock expo-camera (M9 — barcode scanner). The native CameraView can't mount
// in Jest. `CameraView` renders as a plain View exposing its testID so the
// ScanBarcodeSheet tree mounts; the barcode-scan callback is exercised by
// firing it from the test (the mock surfaces no frames). `useCameraPermissions`
// returns a granted permission + a no-op request fn so the permission-gate path
// renders the camera branch by default; per-test overrides take precedence.
jest.mock("expo-camera", () => {
  const { View } = require("react-native");
  const React = require("react");
  const CameraView = React.forwardRef(
    (props: Record<string, unknown>, _ref: unknown) =>
      React.createElement(
        View,
        { testID: (props.testID as string) ?? "camera-view" },
        props.children as React.ReactNode,
      ),
  );
  return {
    __esModule: true,
    CameraView,
    useCameraPermissions: jest.fn(() => [
      { granted: true, canAskAgain: true, status: "granted" },
      jest.fn(async () => ({ granted: true, status: "granted" })),
    ]),
  };
});

// Mock expo-haptics (M9 — water tracker + add-confirm feedback). The native
// taptic engine is a no-op in Jest; tests assert the calls fire via jest.fn().
// An English phone, whatever this computer is set to.
jest.mock("expo-localization", () => ({
  getLocales: jest.fn(() => [{ languageTag: "en-GB" }]),
}));

jest.mock("expo-haptics", () => ({
  __esModule: true,
  selectionAsync: jest.fn(async () => undefined),
  impactAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
  NotificationFeedbackType: {
    Success: "success",
    Warning: "warning",
    Error: "error",
  },
}));

// Mock expo-image (Phase 12.6 — avatars, exercise & recipe/food photos). Render
// the source-driven Image as a plain View that FORWARDS its props (source,
// contentFit, transition, cachePolicy, style, testID) so render tests can still
// assert on the resolved `source.uri`; image decoding/caching is a device
// concern not asserted in Jest.
jest.mock("expo-image", () => {
  const { View } = require("react-native");
  const React = require("react");
  const Image = (props: Record<string, unknown>) =>
    React.createElement(View, {
      ...props,
      testID: (props.testID as string) ?? "image",
    });
  return { __esModule: true, Image };
});

// Mock @shopify/flash-list (M9 — meal/food/recipe lists). The real FlashList
// needs native layout measurement; in Jest we render a plain FlatList-style
// pass-through that maps `data` through `renderItem` so list rows are queryable
// in render tests. `estimatedItemSize` and recycling are device-only concerns.
jest.mock("@shopify/flash-list", () => {
  const { View } = require("react-native");
  const React = require("react");
  function FlashList<T>(props: {
    data?: readonly T[] | null;
    renderItem?: (info: { item: T; index: number }) => React.ReactNode;
    keyExtractor?: (item: T, index: number) => string;
    ListEmptyComponent?: React.ReactNode | (() => React.ReactNode);
    ListHeaderComponent?: React.ReactNode | (() => React.ReactNode);
    ListFooterComponent?: React.ReactNode | (() => React.ReactNode);
    testID?: string;
  }) {
    const resolve = (
      c: React.ReactNode | (() => React.ReactNode),
    ): React.ReactNode => (typeof c === "function" ? c() : c);
    const data = props.data ?? [];
    const header = props.ListHeaderComponent
      ? resolve(props.ListHeaderComponent)
      : null;
    const footer = props.ListFooterComponent
      ? resolve(props.ListFooterComponent)
      : null;
    const body =
      data.length === 0 && props.ListEmptyComponent
        ? resolve(props.ListEmptyComponent)
        : data.map((item, index) =>
            React.createElement(
              React.Fragment,
              {
                key: props.keyExtractor
                  ? props.keyExtractor(item, index)
                  : index,
              },
              props.renderItem?.({ item, index }),
            ),
          );
    return React.createElement(
      View,
      { testID: props.testID ?? "flash-list" },
      header,
      body,
      footer,
    );
  }
  return { __esModule: true, FlashList };
});

// Mock expo-web-browser (used by OAuth flow)
jest.mock("expo-web-browser", () => ({
  openAuthSessionAsync: jest.fn(),
}));

// Mock expo-apple-authentication (Sign in with Apple). Two things need it:
// `supabase.adapter` (signInAsync + the scope enum) and `<AppleSignInButton>`,
// which renders Apple's own `AppleAuthenticationButton` — a native
// ASAuthorizationAppleIDButton that cannot mount under Jest.
//
// The button stands in as a plain View that FORWARDS its props (same approach
// as the expo-image mock above), so render tests can press it via testID AND
// assert the Apple-facing configuration (buttonType / buttonStyle /
// cornerRadius). That assertion is the point: the App Store rejected build
// 1.0 (39) for drawing this button by hand, so the props we hand Apple's
// component are a compliance contract worth testing.
//
// Deliberately NOT a Pressable: Pressable consumes `onPress` into internal
// responder handlers so it never lands on the host element, leaving nothing to
// assert against. Forwarding onto a View keeps `onPress` readable on the host,
// which lets tests invoke it the way the native button does on device.
//
// Note that `fireEvent.press` is NOT a faithful way to drive this: no mock
// reproduces iOS hit-testing of a native ASAuthorizationAppleIDButton, and
// RNTL resolves the press by walking UP to the outermost composite carrying an
// `onPress` — the raw prop passed to <AppleSignInButton> — which sails straight
// past the component's own disabled guard. Call `button.props.onPress()`
// instead; that is precisely what Apple's button invokes.
//
// `isAvailableAsync` resolves true — the availability gate is a real device
// concern; tests that need the unavailable branch override it per-file.
jest.mock("expo-apple-authentication", () => {
  const { View } = require("react-native");
  const React = require("react");
  return {
    __esModule: true,
    isAvailableAsync: jest.fn(async () => true),
    signInAsync: jest.fn(),
    AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
    AppleAuthenticationButtonType: { SIGN_IN: 0, CONTINUE: 1, SIGN_UP: 2 },
    AppleAuthenticationButtonStyle: { WHITE: 0, WHITE_OUTLINE: 1, BLACK: 2 },
    AppleAuthenticationButton: (props: Record<string, unknown>) =>
      React.createElement(View, props),
  };
});

// Mock expo-linking (used by the OAuth redirect URL + invite-code deep links).
// Mirrors the real createURL: prefixes the app scheme and appends any
// `queryParams` as a query string (the real module env-switches the prefix;
// tests only need the standalone custom-scheme form + faithful query handling).
jest.mock("expo-linking", () => ({
  createURL: jest.fn(
    (
      path: string,
      options?: { queryParams?: Record<string, string | undefined | null> },
    ) => {
      const entries = Object.entries(options?.queryParams ?? {}).filter(
        ([, value]) => value != null,
      );
      const query = entries.length
        ? "?" + entries.map(([key, value]) => `${key}=${value}`).join("&")
        : "";
      return `persistencemobile://${path}${query}`;
    },
  ),
  // Auth-callback deep-link capture (useAuthCallbackUrl / AuthCallbackContainer,
  // installed at the root layout) reads these. Default to "no deep link" so any
  // test that mounts the root tree doesn't crash; tests that exercise the
  // callback flow override this module locally.
  getInitialURL: jest.fn(async () => null),
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  useURL: jest.fn(() => null),
}));

// Mock expo-notifications (M3 — native bindings unavailable in Jest).
// The ExpoNotificationsAdapter is a thin wrapper; integration is verified
// on staging EAS builds before merge per FRONTEND_BRIEF § Group C.
// `setNotificationHandler` and `setNotificationChannelAsync` were added
// in the post-M3 staging-bugfix PR — both are called at app boot
// (root layout) and must exist on the mock or the layout test suite
// throws during module-load.
jest.mock("expo-notifications", () => ({
  requestPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  getPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  getExpoPushTokenAsync: jest.fn(async () => ({
    data: "ExponentPushToken[stub]",
    type: "expo",
  })),
  scheduleNotificationAsync: jest.fn(async () => "stub-notif-id"),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => undefined),
  AndroidImportance: {
    MAX: 5,
    HIGH: 4,
    DEFAULT: 3,
    LOW: 2,
    MIN: 1,
    NONE: 0,
    UNSPECIFIED: -1000,
  },
}));

// Mock react-native-purchases — M12 (iOS RevenueCat rail). The native module
// isn't linked in Jest. The `RevenueCatPurchasesAdapter` (production) is the
// only consumer of the real package; hook / container / presenter tests inject
// `MockPurchasesAdapter` via the Adapters context. This global keeps the
// adapter's own module-load (a static `import Purchases from ...`) from
// blowing up the jest module graph, and lets the adapter's unit test drive
// the static methods via `jest.spyOn`.
jest.mock("react-native-purchases", () => ({
  __esModule: true,
  default: {
    configure: jest.fn(),
    setLogLevel: jest.fn(async () => undefined),
    logIn: jest.fn(async () => ({ customerInfo: {}, created: false })),
    logOut: jest.fn(async () => ({})),
    getOfferings: jest.fn(async () => ({ all: {}, current: null })),
    getCustomerInfo: jest.fn(async () => ({
      activeSubscriptions: [],
      managementURL: null,
    })),
    purchasePackage: jest.fn(async () => ({
      customerInfo: { entitlements: { active: {} } },
      productIdentifier: "",
    })),
    restorePurchases: jest.fn(async () => ({ entitlements: { active: {} } })),
    checkTrialOrIntroductoryPriceEligibility: jest.fn(async () => ({})),
  },
  LOG_LEVEL: { DEBUG: "DEBUG", INFO: "INFO" },
  STORE_REPLACEMENT_MODE: {
    WITH_TIME_PRORATION: "WITH_TIME_PRORATION",
  },
  INTRO_ELIGIBILITY_STATUS: {
    INTRO_ELIGIBILITY_STATUS_UNKNOWN: 0,
    INTRO_ELIGIBILITY_STATUS_INELIGIBLE: 1,
    INTRO_ELIGIBILITY_STATUS_ELIGIBLE: 2,
    INTRO_ELIGIBILITY_STATUS_NO_INTRO_OFFER_EXISTS: 3,
  },
}));

// Mock @sentry/react-native — the native crash-reporting SDK isn't linked in
// Jest. The app inits Sentry at module load (app/_layout.tsx) and wraps the
// root via `Sentry.wrap`; this global keeps that module-load from touching
// native bindings and lets the layout tree render. `wrap` passes the component
// through unchanged. The PII scrubbers are exercised directly by
// src/lib/__tests__/sentry.test.ts (which installs its own local mock to
// assert init options). Per-file jest.mock overrides still take precedence.
jest.mock("@sentry/react-native", () => ({
  __esModule: true,
  init: jest.fn(),
  wrap: (component: unknown) => component,
  captureException: jest.fn(),
}));

// Mock @react-native-community/netinfo — the native module isn't
// linked in Jest, so importing it directly throws on its native
// bindings. The `RNNetInfoAdapter` (production) is the only consumer
// of the real package; everywhere else, tests inject
// `InMemoryNetInfoAdapter` via the Adapters context. This global
// mock keeps `RNNetInfoAdapter`'s own module-load from blowing up
// the jest module graph if any test happens to import it.
jest.mock("@react-native-community/netinfo", () => ({
  __esModule: true,
  default: {
    fetch: jest.fn(async () => ({
      isConnected: true,
      isInternetReachable: true,
    })),
    addEventListener: jest.fn(() => () => undefined),
  },
}));

// Mock @react-native-async-storage/async-storage — the native module
// isn't linked in the Jest environment, so importing it directly
// throws `[@RNC/AsyncStorage]: NativeModule: AsyncStorage is null`.
// Required by `useNotificationPermissions` (and any future hook that
// reads / writes the install-scoped permission flag). Per-test
// overrides via `jest.mock(...)` at the top of a test file still
// take precedence over this global.
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
    clear: jest.fn(async () => undefined),
    getAllKeys: jest.fn(async () => []),
    multiGet: jest.fn(async () => []),
    multiSet: jest.fn(async () => undefined),
    multiRemove: jest.fn(async () => undefined),
  },
}));

// Mock @expo/vector-icons to a no-op View. The real Icon component
// kicks off an async font-loader on mount that calls setState after
// the font resolves; if the test finishes before that, the setState
// fires after Jest tears down its environment and emits
// "ReferenceError: You are trying to access a property or method of
// the Jest environment after it has been torn down." Stubbing here
// removes the async leak globally so any test that mounts an Icon
// (sessions, banners, tab icons, etc.) is safe.
jest.mock("@expo/vector-icons", () => {
  const { View } = require("react-native");
  const React = require("react");
  const Icon = (props: Record<string, unknown>) =>
    React.createElement(View, { testID: props.testID });
  return new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === "__esModule") return true;
        return Icon;
      },
    },
  );
});

// `react-native-reanimated-dnd` reaches `react-native-worklets`' native module
// at import time, which cannot initialise under jest — so the library itself is
// mocked and the REAL `ReorderableList` renders on top of it. That keeps its
// composition (header, rows, footer, compact swap, commit mapping) under test
// while leaving the gesture where it can only honestly be checked: on a
// device. `specs/milestones/REORDER-REBUILD/SMOKE_TEST.md` is that gate.
//
// `useSortable` is a HOOK, so its callbacks cannot be fired through a rendered
// view. The mock registers them per row id and exposes them on
// `reorderableTestApi`, which is how a test drives a drag:
//
//   reorderableTestApi.dragStart("row-1");
//   reorderableTestApi.drop("row-1", 2, { "row-1": 2, "row-2": 0, "row-3": 1 });
//
// The registry itself lives in `__tests__/reorderable-test-api.ts` so both the
// mock and the tests can reach the same instance.
// `react-native-worklets` has no native part under jest. `ReorderableList`
// uses `scheduleOnRN` to hop a gesture callback from the UI thread to JS;
// calling it straight through is the same thing, one tick earlier.
jest.mock("react-native-worklets", () => ({
  __esModule: true,
  scheduleOnRN: (fn: (...args: unknown[]) => unknown, ...args: unknown[]) =>
    fn(...args),
}));

jest.mock("react-native-reanimated-dnd", () => {
  const React = require("react");
  const { View } = require("react-native");
  const { mockSortableRows, mockSortableList } =
    require("./reorderable-test-api") as typeof import("./reorderable-test-api");

  const useSortableList = ({
    data,
    itemHeight,
  }: {
    data: { id: string }[];
    itemHeight?: number | number[] | ((item: unknown, i: number) => number);
  }) => {
    // Keep the height resolver where a test can read it. This is the value
    // the real hook lays every row out from, and getting it wrong is what put
    // rows at `index × estimate` — overlapping cards in the session, dead
    // gaps in the editor. Throwing it away here left that untestable.
    mockSortableList.itemHeight = itemHeight;
    // One shared value for the life of the list, as the real hook keeps.
    const positions = React.useRef({ value: {} }).current;
    mockSortableList.positions = positions;
    return {
      positions,
      scrollY: { value: 0 },
      autoScroll: { value: "none" },
      scrollViewRef: { current: null },
      dropProviderRef: { current: null },
      handleScroll: () => {},
      handleScrollEnd: () => {},
      contentHeight: data.length * 100,
      isDynamicHeight: true,
      itemHeights: { value: {} },
      scheduleHeightUpdate: () => {},
      getItemProps: (item: { id: string }) => ({ id: item.id }),
    };
  };

  const useSortable = ({
    id,
    onDragStart,
    onDrop,
  }: {
    id: string;
    onDragStart?: () => void;
    onDrop?: (
      id: string,
      position: number,
      positions?: Record<string, number>,
    ) => void;
  }) => {
    const existing = mockSortableRows.get(id) ?? {};
    mockSortableRows.set(id, { ...existing, onDragStart, onDrop });
    return {
      animatedStyle: {},
      panGestureHandler: { __mockRowId: id, __mockGesture: "pan" },
      handlePanGestureHandler: {
        __mockRowId: id,
        __mockGesture: "handle",
        // The real one returns itself; the row's grip then takes drags or not.
        enabled(on: boolean) {
          const row = mockSortableRows.get(id);
          if (row) row.enabled = on;
          return this;
        },
      },
      registerHandle: () => {},
      isMoving: false,
    };
  };

  const DropProvider = ({ children }: { children: unknown }) =>
    React.createElement(View, null, children);

  return { __esModule: true, DropProvider, useSortable, useSortableList };
});

// Silence known-noisy warnings in tests unless debugging.
// Other warnings (including React act() warnings) still surface.
const SILENCED_WARNINGS = [
  "Require cycle:",
  "Non-serializable values were found in the navigation state",
  "AsyncStorage has been extracted",
];

if (!process.env.DEBUG_TESTS) {
  const originalWarn = console.warn;
  jest.spyOn(console, "warn").mockImplementation((...args: unknown[]) => {
    const message = typeof args[0] === "string" ? args[0] : "";
    if (SILENCED_WARNINGS.some((prefix) => message.startsWith(prefix))) {
      return;
    }
    originalWarn(...args);
  });
}

// The finish pages' pager (PER-60 row 3c). Swipes are native gestures, so
// tests render every page in a row and drive the pager through its props:
// `scrollTo` lands on a page the way a swipe's `onSnapToItem` does.
jest.mock("react-native-reanimated-carousel", () => {
  const React = require("react");
  const { View } = require("react-native");
  const Carousel = React.forwardRef(
    (
      p: {
        data: unknown[];
        renderItem(info: { item: unknown; index: number }): unknown;
        onSnapToItem?(index: number): void;
        onConfigurePanGesture?(gesture: unknown): void;
      },
      ref: unknown,
    ) => {
      React.useImperativeHandle(ref, () => ({
        scrollTo: ({ index }: { index: number }) => p.onSnapToItem?.(index),
      }));
      p.onConfigurePanGesture?.({ activeOffsetX: () => undefined });
      return React.createElement(
        View,
        { testID: "summary-carousel" },
        p.data.map((item, index) =>
          React.createElement(
            View,
            { key: index },
            p.renderItem({ item, index }),
          ),
        ),
      );
    },
  );
  return { __esModule: true, default: Carousel };
});

// The app's text, which `src/application/language.ts` brings in when it runs.
require("@persistence/i18n/mobile");
