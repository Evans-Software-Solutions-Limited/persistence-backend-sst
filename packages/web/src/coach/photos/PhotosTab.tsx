import { Link } from "react-router";
import { t } from "@persistence/i18n";
import { useT } from "@/lib/useT";
import { OfflineBanner } from "../ui/parts";
import { cadenceLabel, compareStats, dateLabel, photoFor } from "./lib";
import {
  POSE_KEY,
  POSES,
  type ClientPhoto,
  type ClientPhotoSet,
  type PhotoPose,
  type PhotosDenial,
} from "./types";
import { usePhotoSrc } from "./usePhotoSrc";
import "./photos.css";

/**
 * Client → Photos on the web (canvas C3.4a): sets by date on the left, two
 * dates compared side by side on the right, by pose, with weight and body fat
 * for both dates. PER-206: the canvas has pose tabs only, so any two dates
 * are picked from the sets themselves: a set swaps in for the one picked
 * before the last.
 */

/** One photo on the board's dark placeholder; the image once it loads. */
export function PhotoTile({
  photo,
  label,
  width,
  height,
  radius,
}: {
  photo: ClientPhoto | null;
  label: string;
  width: number | string;
  height: number | string;
  radius: number;
}) {
  const src = usePhotoSrc(photo);
  return (
    <span
      className="photo-tile"
      role="img"
      aria-label={label}
      style={{ width, height, borderRadius: radius }}
    >
      {label}
      {src && <img src={src} alt="" draggable={false} />}
    </span>
  );
}

export interface PhotosTabProps {
  clientFirst: string;
  /** Ready sets, newest first. */
  sets: ClientPhotoSet[];
  /** The compared sets as [older, newer]; null with fewer than two sets. */
  pair: [ClientPhotoSet, ClientPhotoSet] | null;
  pose: PhotoPose;
  offlineAsOf: string | null;
  onPose: (pose: PhotoPose) => void;
  /** Compare this set with the one picked last. */
  onPickSet: (setId: string) => void;
}

export function PhotosTab(p: PhotosTabProps) {
  const t = useT();
  const pairIds = new Set(p.pair?.map((s) => s.id) ?? []);
  return (
    <>
      {p.offlineAsOf !== null && (
        <OfflineBanner
          subject={t("webCoach:photos.subject", { name: p.clientFirst })}
          asOf={p.offlineAsOf}
        />
      )}
      <div className="photos-grid">
        <section
          className="photos-sets"
          aria-label={t("webCoach:photos.setsLabel")}
        >
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              gap: 8,
              marginBottom: 8,
            }}
          >
            <span className="eb" style={{ flex: 1 }}>
              {cadenceLabel(p.sets)}
            </span>
          </div>
          <div className="photos-sets-grid">
            {p.sets.map((set) => {
              const date = dateLabel(set.takenOn);
              return (
                <button
                  key={set.id}
                  type="button"
                  className="photo-set"
                  aria-pressed={pairIds.has(set.id)}
                  aria-label={t("webCoach:photos.compareDate", { date })}
                  onClick={() => p.onPickSet(set.id)}
                >
                  <span>{date}</span>
                  <span className="thumbs">
                    {POSES.map((pose) => (
                      <PhotoTile
                        key={pose}
                        photo={photoFor(set, pose)}
                        label={t(POSE_KEY[pose])}
                        width={62}
                        height={82}
                        radius={8}
                      />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
        <section
          className="photos-compare"
          aria-label={t("webCoach:photos.compare")}
        >
          <div className="photos-compare-head">
            <span className="eb" style={{ flex: 1 }}>
              {t("webCoach:photos.compare")}
            </span>
            <span
              className="pose-tabs"
              role="tablist"
              aria-label={t("webCoach:photos.poseLabel")}
            >
              {POSES.map((pose) => (
                <button
                  key={pose}
                  type="button"
                  role="tab"
                  aria-selected={pose === p.pose}
                  onClick={() => p.onPose(pose)}
                >
                  {t(POSE_KEY[pose])}
                </button>
              ))}
            </span>
          </div>
          {p.pair ? (
            <Compare {...p} pair={p.pair} />
          ) : (
            <>
              <PhotoTile
                photo={photoFor(p.sets[0], p.pose)}
                label={`${t(POSE_KEY[p.pose])} · ${dateLabel(p.sets[0]!.takenOn)}`}
                width={230}
                height={320}
                radius={12}
              />
              <p className="hint" style={{ marginTop: 12 }}>
                {t("webCoach:photos.needsTwo", { name: p.clientFirst })}
              </p>
            </>
          )}
        </section>
      </div>
    </>
  );
}

function Compare(
  p: PhotosTabProps & { pair: [ClientPhotoSet, ClientPhotoSet] },
) {
  const t = useT();
  const [older, newer] = p.pair;
  const pose = t(POSE_KEY[p.pose]);
  const olderLabel = `${pose} · ${dateLabel(older.takenOn)}`;
  const newerLabel = `${pose} · ${dateLabel(newer.takenOn)}`;
  const stats = compareStats(older, newer);
  return (
    <>
      <div className="photos-pair">
        <PhotoTile
          photo={photoFor(older, p.pose)}
          label={olderLabel}
          width={230}
          height={320}
          radius={12}
        />
        <PhotoTile
          photo={photoFor(newer, p.pose)}
          label={newerLabel}
          width={230}
          height={320}
          radius={12}
        />
      </div>
      <div className="photos-strip">
        <div className="strip">
          <div>
            <b>
              {stats.weight.from}
              <i>→{stats.weight.to}</i>
            </b>
            <span>{t("webCoach:photos.weightKg")}</span>
          </div>
          <div>
            <b>
              {stats.bodyFat.from}
              <i>→{stats.bodyFat.to}</i>
            </b>
            <span>{t("webCoach:photos.bodyFatPercent")}</span>
          </div>
          <div>
            <b>
              {stats.apart.value}
              <i>
                {stats.apart.unit === "d"
                  ? t("webCoach:photos.apartDays")
                  : t("webCoach:photos.apartWeeks")}
              </i>
            </b>
            <span>{t("webCoach:photos.apart")}</span>
          </div>
        </div>
      </div>
    </>
  );
}

const STATE_COPY: Record<
  PhotosDenial | "empty",
  (first: string) => { title: string; body: string }
> = {
  empty: (name) => ({
    title: t("webCoach:photos.emptyTitle"),
    body: t("webCoach:photos.emptyBody", { name }),
  }),
  not_shared: (name) => ({
    title: t("webCoach:photos.notSharedTitle", { name }),
    body: t("webCoach:photos.notSharedBody", { name }),
  }),
  photos_off: (name) => ({
    title: t("webCoach:photos.offTitle", { name }),
    body: t("webCoach:photos.offBody", { name }),
  }),
  ended: (name) => ({
    title: t("webCoach:photos.endedTitle"),
    body: t("webCoach:photos.endedBody", { name }),
  }),
};

/** No photos, not shared, the switch off, or coaching ended. */
export function PhotosState({
  kind,
  clientFirst,
  settingsHref,
}: {
  kind: PhotosDenial | "empty";
  clientFirst: string;
  settingsHref: string;
}) {
  const t = useT();
  const copy = STATE_COPY[kind](clientFirst);
  return (
    <div className="photos-empty" role="status" data-state={kind}>
      <b>{copy.title}</b>
      <span className="sub">{copy.body}</span>
      {kind === "photos_off" && (
        <Link to={settingsHref} className="lk" style={{ alignSelf: "start" }}>
          {t("webCoach:photos.openSettings")}
        </Link>
      )}
    </div>
  );
}
