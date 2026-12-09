import { describe, expect, it } from "vitest";
import { webConnectSrcOrigins } from "../webContentSecurityPolicy";

describe("webConnectSrcOrigins", () => {
  it("includes the configured Supabase origin used by admin auth", () => {
    expect(webConnectSrcOrigins("https://project-ref.supabase.co")).toContain(
      "https://project-ref.supabase.co",
    );
  });

  it("allows the Tradedoubler conversion beacons (PER-3)", () => {
    expect(webConnectSrcOrigins("https://project-ref.supabase.co")).toContain(
      "https://tbs.tradedoubler.com",
    );
  });
});

describe("webConnectSrcOrigins: coach chat", () => {
  it("allows Stream's REST API and websocket (PER-136)", () => {
    const origins = webConnectSrcOrigins("https://project-ref.supabase.co");
    expect(origins).toContain("https://chat.stream-io-api.com");
    expect(origins).toContain("wss://chat.stream-io-api.com");
  });
});
