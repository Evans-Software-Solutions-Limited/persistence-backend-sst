import {
  HOME_ROUTE,
  TRAIN_ROUTE,
  redirectSystemPathForDeepLink,
  resolveNotificationRoute,
} from "@/application/notifications/deep-link";

describe("resolveNotificationRoute", () => {
  it("falls back to Home for null / undefined / empty", () => {
    expect(resolveNotificationRoute(null)).toBe(HOME_ROUTE);
    expect(resolveNotificationRoute(undefined)).toBe(HOME_ROUTE);
    expect(resolveNotificationRoute("")).toBe(HOME_ROUTE);
    expect(resolveNotificationRoute("   ")).toBe(HOME_ROUTE);
  });

  it("remaps legacy paths to current routes", () => {
    expect(resolveNotificationRoute("/progress")).toBe("/(app)/(tabs)/you");
    expect(resolveNotificationRoute("/notifications")).toBe(
      "/(app)/notifications",
    );
    expect(resolveNotificationRoute("/profile/notifications")).toBe(
      "/(app)/profile/notifications",
    );
  });

  it("routes the coach nutrition-target links to Fuel (PER-96)", () => {
    // Core's nutrition_target_set_by_trainer emits `/nutrition/targets`, which
    // is not an app route: passed through, it hit the root +not-found screen.
    expect(resolveNotificationRoute("/nutrition/targets")).toBe(
      "/(app)/fuel/targets",
    );
    expect(resolveNotificationRoute("/nutrition")).toBe("/(app)/(tabs)/fuel");
  });

  it("passes through an already-absolute app path", () => {
    expect(resolveNotificationRoute("/(app)/(tabs)/you")).toBe(
      "/(app)/(tabs)/you",
    );
    expect(resolveNotificationRoute("/(app)/workouts/abc")).toBe(
      "/(app)/workouts/abc",
    );
    // The athlete's coach_message row opens the thread.
    expect(
      resolveNotificationRoute("/(app)/chat/coach-rel-1", "coach_message"),
    ).toBe("/(app)/chat/coach-rel-1");
  });

  it("falls back to Home for an unknown non-absolute link", () => {
    expect(resolveNotificationRoute("garbage")).toBe(HOME_ROUTE);
  });

  it("maps custom-scheme links to in-app routes", () => {
    expect(
      resolveNotificationRoute(
        "persistencemobile://requests?relationshipId=rel-1",
      ),
    ).toBe("/(app)/requests?relationshipId=rel-1");
    expect(resolveNotificationRoute("persistencemobile://requests")).toBe(
      "/(app)/requests",
    );
    expect(
      resolveNotificationRoute("persistencemobile://clients?clientId=c-1"),
    ).toBe("/(app)/(tabs)/clients?clientId=c-1");
    expect(resolveNotificationRoute("persistencemobile://profile")).toBe(
      "/(app)/(tabs)/you",
    );
  });

  it("maps the M17 train host to the Train hub route", () => {
    expect(resolveNotificationRoute("persistencemobile://train")).toBe(
      TRAIN_ROUTE,
    );
    expect(TRAIN_ROUTE).toBe("/(app)/(tabs)/train");
  });

  it("falls back to Home for an unknown custom-scheme host", () => {
    expect(resolveNotificationRoute("persistencemobile://wat?x=1")).toBe(
      HOME_ROUTE,
    );
  });

  it("maps the Phase 8 accept-invite host to the athlete redeem route, preserving the query string", () => {
    expect(
      resolveNotificationRoute("persistencemobile://accept-invite?code=AB23CD"),
    ).toBe("/(app)/accept-invite?code=AB23CD");
    expect(resolveNotificationRoute("persistencemobile://accept-invite")).toBe(
      "/(app)/accept-invite",
    );
  });

  it("resolves staging/dev scheme-family links identically to the prod scheme", () => {
    expect(
      resolveNotificationRoute(
        "persistencemobile-staging://accept-invite?code=AB23CD",
      ),
    ).toBe("/(app)/accept-invite?code=AB23CD");
    expect(
      resolveNotificationRoute(
        "persistencemobile-dev://accept-invite?code=AB23CD",
      ),
    ).toBe("/(app)/accept-invite?code=AB23CD");
    expect(
      resolveNotificationRoute(
        "persistencemobile-staging://clients?clientId=c-1",
      ),
    ).toBe("/(app)/(tabs)/clients?clientId=c-1");
  });

  it("does not treat a non-app scheme as a custom-scheme host link", () => {
    expect(resolveNotificationRoute("https://evil.example/clients")).toBe(
      HOME_ROUTE,
    );
    expect(resolveNotificationRoute("exp://127.0.0.1:8081/clients")).toBe(
      HOME_ROUTE,
    );
  });
});

describe("redirectSystemPathForDeepLink", () => {
  it("rewrites a full custom-scheme host-form URL, preserving the query", () => {
    expect(
      redirectSystemPathForDeepLink(
        "persistencemobile://accept-invite?code=AB23CD",
      ),
    ).toBe("/(app)/accept-invite?code=AB23CD");
  });

  it("rewrites the Linking.createURL canonical (leading-slash) form", () => {
    expect(
      redirectSystemPathForDeepLink(
        "persistencemobile:///accept-invite?code=AB23CD",
      ),
    ).toBe("/(app)/accept-invite?code=AB23CD");
  });

  it("rewrites the bare host-form path Expo Router hands the redirect", () => {
    expect(redirectSystemPathForDeepLink("accept-invite?code=AB23CD")).toBe(
      "/(app)/accept-invite?code=AB23CD",
    );
  });

  it("rewrites the bare leading-slash path form", () => {
    expect(redirectSystemPathForDeepLink("/accept-invite?code=AB23CD")).toBe(
      "/(app)/accept-invite?code=AB23CD",
    );
  });

  it("maps a known host with no query string", () => {
    expect(redirectSystemPathForDeepLink("accept-invite")).toBe(
      "/(app)/accept-invite",
    );
    expect(redirectSystemPathForDeepLink("requests?relationshipId=rel-1")).toBe(
      "/(app)/requests?relationshipId=rel-1",
    );
  });

  it("returns an unrecognised path UNCHANGED so Expo Router can match it", () => {
    expect(redirectSystemPathForDeepLink("/(app)/(tabs)/you")).toBe(
      "/(app)/(tabs)/you",
    );
    expect(redirectSystemPathForDeepLink("/some/unknown/route")).toBe(
      "/some/unknown/route",
    );
    expect(redirectSystemPathForDeepLink("wat?x=1")).toBe("wat?x=1");
    // A normal cold launch hands the redirect the root path — pass it through.
    expect(redirectSystemPathForDeepLink("/")).toBe("/");
  });

  it("falls back to Home for null / undefined / empty", () => {
    expect(redirectSystemPathForDeepLink(null)).toBe(HOME_ROUTE);
    expect(redirectSystemPathForDeepLink(undefined)).toBe(HOME_ROUTE);
    expect(redirectSystemPathForDeepLink("")).toBe(HOME_ROUTE);
  });

  it("rewrites staging/dev scheme-family host-form URLs identically to the prod scheme", () => {
    expect(
      redirectSystemPathForDeepLink(
        "persistencemobile-staging://accept-invite?code=AB23CD",
      ),
    ).toBe("/(app)/accept-invite?code=AB23CD");
    expect(
      redirectSystemPathForDeepLink(
        "persistencemobile-dev://accept-invite?code=AB23CD",
      ),
    ).toBe("/(app)/accept-invite?code=AB23CD");
  });

  it("does not treat a non-app scheme as a custom-scheme host link", () => {
    expect(redirectSystemPathForDeepLink("https://evil.example/clients")).toBe(
      "https://evil.example/clients",
    );
  });

  it("routes the auth/callback deep link to the bare callback route, dropping the token fragment", () => {
    // Full custom-scheme URL with the Supabase token fragment — the fragment
    // is dropped from the routed path (the screen reads it off the raw URL).
    expect(
      redirectSystemPathForDeepLink(
        "persistencemobile://auth/callback#access_token=abc&refresh_token=def&type=signup",
      ),
    ).toBe("/auth/callback");
    // Linking.createURL canonical (leading-slash) form.
    expect(redirectSystemPathForDeepLink("/auth/callback")).toBe(
      "/auth/callback",
    );
    // Bare host-form + an error fragment.
    expect(
      redirectSystemPathForDeepLink("auth/callback#error=access_denied"),
    ).toBe("/auth/callback");
    // Staging/dev scheme families resolve identically.
    expect(
      redirectSystemPathForDeepLink(
        "persistencemobile-staging://auth/callback#access_token=x&refresh_token=y",
      ),
    ).toBe("/auth/callback");
  });
});

it.each([null, "persistencemobile-staging://profile", "/(app)/(tabs)/you"])(
  "routes legacy friend requests to partners (%s)",
  (link) => {
    expect(resolveNotificationRoute(link, "friend_request")).toBe(
      "/(app)/together/partners",
    );
  },
);

it("PER-144: a session push opens the Coach tab on that session", () => {
  expect(resolveNotificationRoute(null, "coach_session", "s 1")).toBe(
    "/(app)/(tabs)/coach?sessionId=s%201",
  );
  // Without its id it still opens the Coach tab.
  expect(resolveNotificationRoute(null, "coach_session", null)).toBe(
    "/(app)/(tabs)/coach",
  );
  // The resolved route passes through a second resolve (push tap path).
  expect(resolveNotificationRoute("/(app)/(tabs)/coach?sessionId=s1")).toBe(
    "/(app)/(tabs)/coach?sessionId=s1",
  );
});

it.each(["form_request", "form_reminder"])(
  "PER-130: a %s opens that form; without its id it falls back as before",
  (type) => {
    expect(resolveNotificationRoute(null, type, "req 1")).toBe(
      "/(app)/forms/req%201",
    );
    expect(resolveNotificationRoute(null, type, null)).toBe("/(app)/(tabs)");
  },
);

describe("PER-154: form push deep links", () => {
  const id = "0b9c6f2e-6d8a-4f1e-9a51-3c2d7e8f9a10";

  it.each([
    `persistencemobile://forms/${id}`,
    `persistencemobile-staging://forms/${id}`,
    `persistencemobile-dev://forms/${id}`,
  ])("%s opens that form, with no type or entity (a push tap)", (link) => {
    expect(resolveNotificationRoute(link)).toBe(`/(app)/forms/${id}`);
  });

  it.each([
    "persistencemobile://forms/",
    "persistencemobile://forms",
    `persistencemobile://forms/${id}/extra`,
    "persistencemobile://forms/../(tabs)",
    "persistencemobile://forms/a b",
  ])("a malformed form link (%s) falls back to Home", (link) => {
    expect(resolveNotificationRoute(link)).toBe(HOME_ROUTE);
  });
});

describe("PER-254: a workout a partner logged for me", () => {
  const id = "33333333-3333-4333-8333-333333333333";
  const route = `/(app)/together/sent-workouts/${id}`;
  it.each(["persistencemobile", "persistencemobile-staging"])(
    "opens its review from a tap and from the OS (%s)",
    (scheme) => {
      const link = `${scheme}://together/sent-workouts/${id}`;
      expect(resolveNotificationRoute(link, "sent_workout", id)).toBe(route);
      expect(redirectSystemPathForDeepLink(link)).toBe(route);
      expect(
        redirectSystemPathForDeepLink(`/together/sent-workouts/${id}`),
      ).toBe(route);
    },
  );
  it("opens the sender's own workout from its link", () => {
    const link = `persistencemobile://together/sent-workouts/sent/${id}`;
    const sent = `/(app)/together/sent-workouts/sent/${id}`;
    expect(resolveNotificationRoute(link, "sent_workout", id)).toBe(sent);
    expect(redirectSystemPathForDeepLink(link)).toBe(sent);
  });
  it("sends a bad id Home", () => {
    for (const path of ["sent", "sent/..", `sent/${id}/x`, "..", ""])
      expect(
        resolveNotificationRoute(
          `persistencemobile://together/sent-workouts/${path}`,
          "sent_workout",
        ),
      ).toBe(HOME_ROUTE);
  });
});
