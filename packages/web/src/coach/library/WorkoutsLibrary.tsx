import { LibraryTabs } from "../forms/FormsLibrary";
import {
  IconCopy,
  IconDumbbell,
  IconEyeOff,
  IconPencil,
  IconPlus,
  IconSearch,
} from "../ui/icons";
import { LoadError, Notice, OfflineBanner } from "../ui/parts";
import { editedLabel, usageLine, type WorkoutUse } from "./programmes";
import type { CoachWorkout } from "./types";
import { exerciseLine, setCount, workoutMeta } from "./workoutBuilder";
import "./library.css";

export interface WorkoutsLibraryProps {
  all: CoachWorkout[] | null;
  shown: CoachWorkout[];
  query: string;
  selected: CoachWorkout | null;
  /** Programme count per workout id. */
  programmeCounts: ReadonlyMap<string, number>;
  selectedUses: WorkoutUse[];
  offlineAsOf: string | null;
  loadError: string | null;
  error: string | null;
  busy: boolean;
  onQuery: (q: string) => void;
  onClear: () => void;
  onRetry: () => void;
  onCreate: () => void;
  onSelect: (id: string) => void;
  onEdit: (id: string) => void;
  onDuplicate: (id: string) => void;
  onOpenProgramme: (id: string) => void;
  /** C12e tab count: every programme (null while loading). */
  programmeCount?: number | null;
}

/** C12e Library → Workouts, with S2 and the shared list states. */
export function WorkoutsLibrary(p: WorkoutsLibraryProps) {
  const offline = p.offlineAsOf !== null;
  return (
    <>
      <LibraryTabs
        current="workouts"
        counts={{
          workouts: p.all ? p.all.length : null,
          programmes: p.programmeCount ?? null,
        }}
      />
      <header className="lib-head">
        <div>
          <h1 className="h1">Workouts</h1>
          <span className="sub">
            Build a workout once, then use it in any programme.
          </span>
        </div>
        {p.all && p.all.length > 0 && (
          <label
            className="search-field"
            style={{ width: 260, maxWidth: "100%" }}
          >
            <IconSearch size={16} />
            <span className="sr-only">Search workouts</span>
            <input
              type="search"
              className="fld"
              placeholder="Search workouts"
              value={p.query}
              onChange={(e) => p.onQuery(e.target.value)}
            />
          </label>
        )}
        <button
          type="button"
          className="btn v sm"
          onClick={p.onCreate}
          disabled={offline}
        >
          <IconPlus size={16} />
          Create workout
        </button>
      </header>
      {offline && (
        <OfflineBanner subject="your workouts" asOf={p.offlineAsOf} />
      )}
      {p.error && <Notice tone="error">{p.error}</Notice>}
      <Body {...p} />
    </>
  );
}

function Body(p: WorkoutsLibraryProps) {
  if (p.all === null) {
    if (p.loadError)
      return <LoadError message={p.loadError} onRetry={p.onRetry} />;
    return (
      <div role="status" aria-label="Loading your workouts">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="lib-skel" />
        ))}
      </div>
    );
  }
  if (p.all.length === 0) {
    return (
      <div className="lib-empty">
        <h2 className="h2">No workouts yet</h2>
        <span className="sub">
          Build a workout to assign to your clients or keep for yourself.
        </span>
        <button
          type="button"
          className="btn v sm"
          onClick={p.onCreate}
          disabled={p.offlineAsOf !== null}
        >
          <IconPlus size={16} />
          Create workout
        </button>
      </div>
    );
  }
  return (
    <div className="lib-split">
      {p.shown.length === 0 ? (
        <div className="lib-empty">
          <h2 className="h2">Nothing here</h2>
          <span className="sub">No workouts match that search.</span>
          <button type="button" className="btn ghost sm" onClick={p.onClear}>
            Clear search
          </button>
        </div>
      ) : (
        <div className="lib-table-wrap">
          <table className="roster">
            <thead>
              <tr>
                <th>Name</th>
                <th>Exercises</th>
                <th>Sets</th>
                <th>In programmes</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {p.shown.map((w) => (
                <tr
                  key={w.id}
                  className="lib-row"
                  aria-selected={p.selected?.id === w.id}
                  onClick={() => p.onSelect(w.id)}
                >
                  <td>
                    <button
                      type="button"
                      className="lib-name"
                      aria-pressed={p.selected?.id === w.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        p.onSelect(w.id);
                      }}
                    >
                      <span className="lib-name-row">
                        {w.name}
                        {!w.showInOwnerLibrary && (
                          <span className="lib-hidden">
                            <IconEyeOff size={14} />
                            Hidden from my workouts
                          </span>
                        )}
                      </span>
                    </button>
                  </td>
                  <td className="mono">{w.exercises.length}</td>
                  <td className="mono">{setCount(w)}</td>
                  <td
                    className={`mono lib-on${p.programmeCounts.get(w.id) ? "" : " none"}`}
                  >
                    {p.programmeCounts.get(w.id) ?? 0}
                  </td>
                  <td className="lib-upd">
                    {editedLabel(w.updatedAt ?? w.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {p.selected && <Preview {...p} workout={p.selected} />}
    </div>
  );
}

function Preview(p: WorkoutsLibraryProps & { workout: CoachWorkout }) {
  const w = p.workout;
  const offline = p.offlineAsOf !== null;
  return (
    <aside className="lib-side" aria-label={`${w.name} preview`}>
      <div>
        <h2 className="h2">{w.name}</h2>
        <span className="sub">{workoutMeta(w)}</span>
      </div>
      <div>
        {[...w.exercises]
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((ex) => (
            <div key={ex.id} className="lib-prev-ex">
              <IconDumbbell size={16} />
              <span className="tx">
                <span className="n">{ex.exercise?.name ?? "Exercise"}</span>
                <span className="hint">{exerciseLine(ex)}</span>
              </span>
            </div>
          ))}
      </div>
      {p.selectedUses.length > 0 && (
        <div>
          <h3 className="st" style={{ margin: 0 }}>
            In programmes
          </h3>
          {p.selectedUses.map((u) => (
            <button
              key={u.programmeId}
              type="button"
              className="row"
              onClick={() => p.onOpenProgramme(u.programmeId)}
            >
              <span className="tx">
                <span className="n">{u.name}</span>
                <span className="s">{usageLine(u)}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="lib-half">
        <button
          type="button"
          className="btn ghost sm"
          onClick={() => p.onDuplicate(w.id)}
          disabled={offline || p.busy}
        >
          <IconCopy size={16} />
          Duplicate
        </button>
        <button
          type="button"
          className="btn v sm"
          onClick={() => p.onEdit(w.id)}
          disabled={offline}
        >
          <IconPencil size={16} />
          Edit
        </button>
      </div>
    </aside>
  );
}
