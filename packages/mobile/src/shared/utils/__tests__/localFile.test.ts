import { Platform } from "react-native";
import { localFileSize, readLocalFile, uploadBody } from "../localFile";

/** A fake expo-file-system: files by URI, with their size on disk. */
const mockFiles = new Map<string, number>();
jest.mock("expo-file-system", () => ({
  File: jest.fn().mockImplementation((uri: string) => ({
    exists: mockFiles.has(uri),
    size: mockFiles.get(uri) ?? 0,
  })),
}));

const originalOS = Platform.OS;
afterEach(() => {
  Platform.OS = originalOS;
  mockFiles.clear();
});

describe("readLocalFile on iOS (fetch → Blob)", () => {
  const fetchSpy = jest.spyOn(globalThis, "fetch");
  beforeEach(() => {
    Platform.OS = "ios";
  });
  afterAll(() => fetchSpy.mockRestore());

  it("returns the file's bytes", async () => {
    fetchSpy.mockResolvedValueOnce({
      ok: true,
      status: 200,
      blob: async () => new Blob(["jpeg"]),
    } as never);
    const blob = await readLocalFile("file:///a.jpg");
    expect(blob.size).toBe(4);
    expect(blob).toBeInstanceOf(Blob);
    expect(fetchSpy).toHaveBeenCalledWith("file:///a.jpg");
  });

  it("accepts a status-0 local read", async () => {
    fetchSpy.mockResolvedValueOnce({
      ok: false,
      status: 0,
      blob: async () => new Blob(["x"]),
    } as never);
    await expect(readLocalFile("file:///a.jpg")).resolves.toBeTruthy();
  });

  it("throws when the file is unreadable, empty or gone", async () => {
    fetchSpy.mockResolvedValueOnce({
      ok: false,
      status: 404,
      blob: async () => new Blob([]),
    } as never);
    await expect(readLocalFile("file:///a.jpg")).rejects.toThrow("(404)");
    fetchSpy.mockResolvedValueOnce({
      ok: true,
      status: 200,
      blob: async () => new Blob([]),
    } as never);
    await expect(readLocalFile("file:///a.jpg")).rejects.toThrow("empty");
    fetchSpy.mockRejectedValueOnce(new Error("No such file"));
    await expect(readLocalFile("file:///a.jpg")).rejects.toThrow(
      "No such file",
    );
  });
});

describe("readLocalFile on Android (no fetch: RN can't fetch file://)", () => {
  const fetchSpy = jest.spyOn(globalThis, "fetch");
  beforeEach(() => {
    Platform.OS = "android";
    fetchSpy.mockClear();
  });
  afterAll(() => fetchSpy.mockRestore());

  it("measures the file on disk and returns a { uri, size } reference", async () => {
    mockFiles.set("file:///cache/ImageManipulator/x.jpg", 412_345);
    await expect(
      readLocalFile("file:///cache/ImageManipulator/x.jpg"),
    ).resolves.toEqual({
      uri: "file:///cache/ImageManipulator/x.jpg",
      size: 412_345,
    });
    // fetch(file://) always rejects on Android RN 0.83: never used there.
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("throws when the file is gone or empty", async () => {
    await expect(readLocalFile("file:///gone.jpg")).rejects.toThrow(
      "Photo file is missing",
    );
    mockFiles.set("file:///empty.jpg", 0);
    await expect(readLocalFile("file:///empty.jpg")).rejects.toThrow(
      "Photo file is empty",
    );
  });
});

describe("localFileSize", () => {
  it("reads the size without loading the file", () => {
    mockFiles.set("file:///a.jpg", 10);
    expect(localFileSize("file:///a.jpg")).toBe(10);
    expect(() => localFileSize("file:///b.jpg")).toThrow("missing");
  });
});

describe("uploadBody", () => {
  it("passes a Blob or a { uri } reference through unchanged for fetch", () => {
    const blob = new Blob(["x"]);
    expect(uploadBody(blob)).toBe(blob);
    const ref = { uri: "file:///a.jpg", size: 3 };
    expect(uploadBody(ref)).toBe(ref);
  });
});
