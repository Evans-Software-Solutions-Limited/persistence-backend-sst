import { File } from "expo-file-system";
import { Platform } from "react-native";

import type { UploadFile } from "@/domain/models/uploadFile";

export type { LocalFileRef, UploadFile } from "@/domain/models/uploadFile";

/** Narrow an {@link UploadFile} to what `fetch` takes as a body. */
export function uploadBody(file: UploadFile): BodyInit {
  // A LocalFileRef isn't in the DOM's BodyInit, but RN's fetch sends
  // `{ uri }` bodies as-is to native networking (convertRequestBody).
  return file as unknown as BodyInit;
}

/**
 * The size in bytes of a file kept on the phone, read with
 * `expo-file-system` (no bytes are loaded). Throws if it is gone or empty.
 */
export function localFileSize(uri: string): number {
  const file = new File(uri);
  if (!file.exists) throw new Error("Photo file is missing");
  const size = file.size;
  if (!size) throw new Error("Photo file is empty");
  return size;
}

/**
 * Read a file kept on the phone (a `file://` URI from the image picker or
 * `expo-image-manipulator`) so it can be measured and uploaded.
 *
 * - iOS: React Native's `fetch` serves the file as a Blob.
 * - Android: `fetch(file://)` always rejects ("Network request failed") on
 *   RN 0.83: its networking module reads the file, then builds an OkHttp
 *   `Request` from the `file://` URL, which OkHttp refuses (http/https only).
 *   So Android measures the file with `expo-file-system` and returns a
 *   {@link LocalFileRef} that the upload streams from disk.
 *
 * A file that has gone (e.g. the OS cleared the app's cache) throws, so
 * callers can tell "the file is gone" from a network failure.
 */
export async function readLocalFile(uri: string): Promise<UploadFile> {
  if (Platform.OS === "android") {
    return { uri, size: localFileSize(uri) };
  }
  const response = await fetch(uri);
  // Local file reads report status 0 on some platforms.
  if (!response.ok && response.status !== 0) {
    throw new Error(`Photo file unreadable (${response.status})`);
  }
  const blob = await response.blob();
  if (blob.size === 0) throw new Error("Photo file is empty");
  return blob;
}
