/**
 * A file on the phone that React Native's networking reads itself when it
 * is sent as a request body: `fetch(url, { body: { uri } })` streams the
 * file from disk (RN's `{ uri }` request body). Android uploads use this
 * because RN can't turn a local file into a Blob there (see
 * `readLocalFile` in `shared/utils/localFile.ts`).
 *
 * The presigned upload links always send `Content-Type`, which Android needs
 * for a `{ uri }` body.
 */
export type LocalFileRef = {
  readonly uri: string;
  /** Bytes on disk. */
  readonly size: number;
};

/**
 * A local file ready to upload: a Blob (iOS) or a {@link LocalFileRef}
 * (Android). Both carry `size`, and both can be a `fetch` body.
 */
export type UploadFile = Blob | LocalFileRef;
