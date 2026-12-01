import { pushProviderName } from "@/domain/models/chat";

describe("pushProviderName", () => {
  it("names the Stream config for each platform and build", () => {
    expect(pushProviderName("apn", "production")).toBe("ios-production");
    expect(pushProviderName("firebase", "production")).toBe(
      "android-production",
    );
    expect(pushProviderName("apn", "staging")).toBe("ios-staging");
    expect(pushProviderName("firebase", "staging")).toBe("android-staging");
    expect(pushProviderName("apn", "development")).toBe("ios-development");
    expect(pushProviderName("firebase", "development")).toBe(
      "android-development",
    );
  });

  it("treats an unknown or missing variant as a development build", () => {
    expect(pushProviderName("firebase", undefined)).toBe("android-development");
    expect(pushProviderName("apn", "something-else")).toBe("ios-development");
  });
});
