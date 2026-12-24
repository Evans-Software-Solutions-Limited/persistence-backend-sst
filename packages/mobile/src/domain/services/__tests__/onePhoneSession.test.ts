import {
  activePartners,
  addRow,
  canLogForPartners,
  choosePartners,
  editRow,
  followWorkout,
  halfFilled,
  hasLoggedSets,
  onePhoneSnapshot,
  previousToRead,
  ratePartner,
  setPrevious,
  shownStatus,
  startOnePhone,
  toSentWorkout,
  type OnePhoneLive,
} from "../onePhoneSession";
import {
  alex,
  at,
  HINGE,
  jo,
  kemi,
  ME,
  mintUuid as uuid,
  ownSession,
  sam,
  SQUAT,
} from "@/ui/presenters/onePhone/__tests__/onePhoneFixtures";

const start = (...people: (typeof jo)[]) =>
  startOnePhone(ownSession(), people.length ? people : [jo, sam], uuid);
const plan = (l: OnePhoneLive, exerciseId: string) =>
  l.exercises.find((e) => e.exerciseId === exerciseId)!.planExerciseId;
const rows = (l: OnePhoneLive, who: { userId: string }, exerciseId: string) =>
  l.partners.find((p) => p.userId === who.userId)!.rows[plan(l, exerciseId)]!;
const log = (l: OnePhoneLive, who: { userId: string }, exerciseId = SQUAT) =>
  editRow(l, who.userId, rows(l, who, exerciseId)[0]!.setId, {
    reps: 8,
    weightKg: 70,
  });
const times = { startedAt: at(17, 18, 5), completedAt: at(17, 18, 57) };

it("takes lifts only, as Train together does", () => {
  const e = { exerciseId: SQUAT, supersetGroup: null };
  expect(canLogForPartners([e, { ...e, category: "strength" }])).toBe(true);
  expect(canLogForPartners([])).toBe(false);
  expect(canLogForPartners([{ ...e, category: "cardio" }])).toBe(false);
  expect(canLogForPartners([{ ...e, supersetGroup: 1 }])).toBe(false);
  expect(canLogForPartners([{ ...e, exerciseId: "local-9" }])).toBe(false);
  expect(canLogForPartners(Array(101).fill(e))).toBe(false);
});

it("starts every partner with the plan's empty rows, never the athlete's numbers", () => {
  const live = start();
  expect(live.exercises.map((e) => [e.name, e.targetSets])).toEqual([
    ["Back Squat", 2],
    ["Romanian Deadlift", 1],
  ]);
  for (const who of [jo, sam])
    expect(rows(live, who, SQUAT)).toEqual([
      { setId: expect.any(String), reps: null, weightKg: null },
      { setId: expect.any(String), reps: null, weightKg: null },
    ]);
  const ids = live.partners.flatMap((p) =>
    Object.values(p.rows).flatMap((r) => r.map((x) => x.setId)),
  );
  expect(new Set(ids).size).toBe(6);
  expect(live.partners.some(hasLoggedSets)).toBe(false);
});

it("never takes more than three partners", () => {
  expect(activePartners(start(jo, sam, kemi, alex))).toHaveLength(3);
});

it("keeps one partner's sets out of another's", () => {
  const live = log(start(), sam);
  expect(rows(live, sam, SQUAT)[0]).toMatchObject({ reps: 8, weightKg: 70 });
  expect(rows(live, jo, SQUAT)[0]).toMatchObject({
    reps: null,
    weightKg: null,
  });
});

it("follows the athlete's list, keeping an exercise a partner already logged", () => {
  let live = log(start(), jo, HINGE);
  const session = ownSession();
  expect(followWorkout(live, session, uuid)).toBe(live);
  const [squat, hinge] = session.exercises;
  // Hinge removed (Jo logged it), squat swapped, and a run nobody can log.
  const other = "77777777-1111-4111-8111-111111111111";
  live = followWorkout(
    live,
    {
      ...session,
      exercises: [
        { ...squat!, exerciseId: other, exerciseName: "Front Squat" },
        { ...hinge!, id: "e3", exerciseId: "local-x" },
      ],
    },
    uuid,
  );
  expect(live.exercises.map((e) => e.name)).toEqual([
    "Front Squat",
    "Romanian Deadlift",
  ]);
  expect(rows(live, sam, other)).toHaveLength(2);
  expect(rows(live, jo, HINGE)[0]!.reps).toBe(8);
});

it("gives someone ticked again their sets back, and sends nothing for someone taken out", () => {
  let live = log(log(start(), jo), sam);
  live = choosePartners(live, [jo, kemi], uuid);
  expect(activePartners(live).map((p) => p.userId)).toEqual([
    jo.userId,
    kemi.userId,
  ]);
  expect(rows(live, kemi, SQUAT)).toHaveLength(2);
  expect(
    toSentWorkout(live, times, uuid)!.partners.map((p) => p.userId),
  ).toEqual([jo.userId]);
  live = choosePartners(live, [sam], uuid);
  expect(rows(live, sam, SQUAT)[0]!.reps).toBe(8);
});

it("adds a row up to the server's limit and keeps numbers within it", () => {
  let live = start(jo);
  for (let i = 0; i < 120; i++)
    live = addRow(live, jo.userId, plan(live, HINGE), uuid);
  expect(rows(live, jo, HINGE)).toHaveLength(100);
  live = editRow(live, jo.userId, rows(live, jo, HINGE)[0]!.setId, {
    reps: 99_999,
    weightKg: -5,
  });
  expect(rows(live, jo, HINGE)[0]).toMatchObject({
    reps: 10_000,
    weightKg: 0,
  });
  expect(addRow(live, jo.userId, "unknown", uuid)).not.toBe(live);
});

it("shows the partner view phone data: logged, half-filled and empty rows", () => {
  let live = log(start(), sam);
  const second = rows(live, sam, SQUAT)[1]!.setId;
  live = editRow(live, sam.userId, second, { reps: 6, weightKg: null });
  const snapshot = onePhoneSnapshot(live, ME);
  const sets = snapshot.athletes.find((a) => a.userId === sam.userId)!
    .exercises[plan(live, SQUAT)]!.sets;
  expect(sets.map((s) => s.completed)).toEqual([true, false]);
  expect(
    halfFilled(live.partners.find((p) => p.userId === sam.userId)!),
  ).toEqual({ [second]: { reps: 6, weightKg: null, base: "" } });
  expect(snapshot.grants).toContainEqual(
    expect.objectContaining({
      ownerId: sam.userId,
      recipientId: ME,
      consent: { numbers: true, prev: false, logging: true },
    }),
  );
});

it("reads previous numbers only from those who share, once per exercise, and drops them on a no", () => {
  let live = start();
  const [first, second] = live.partners;
  expect(previousToRead(live, first!)).toEqual([SQUAT, HINGE]);
  expect(previousToRead(live, second!)).toEqual([]);
  const value = {
    exerciseId: SQUAT,
    setNumber: 1,
    reps: 5,
    weightKg: 60,
    recordedAt: at(10, 9),
  };
  live = setPrevious(live, jo.userId, {
    exerciseIds: [SQUAT],
    values: [value],
  });
  expect(previousToRead(live, live.partners[0]!)).toEqual([HINGE]);
  expect(onePhoneSnapshot(live, ME).previous[jo.userId]).toEqual([
    { ...value, recordedAt: Date.parse(value.recordedAt) },
  ]);
  live = setPrevious(live, jo.userId, null);
  expect(live.partners[0]).toMatchObject({
    sharesPrevious: false,
    previous: [],
  });
  expect(previousToRead(live, live.partners[0]!)).toEqual([]);
});

it("sends logged sets only, with the partner's own rating or none", () => {
  let live = log(log(start(), jo), sam);
  live = ratePartner(live, jo.userId, 6);
  live = editRow(live, jo.userId, rows(live, jo, SQUAT)[1]!.setId, {
    reps: 6,
    weightKg: null,
  });
  const sent = toSentWorkout({ ...live, name: " " }, times, uuid)!;
  const [forJo, forSam] = sent.partners;
  expect(forJo!.body).toMatchObject({
    ...times,
    recipientId: jo.userId,
    clientWorkoutId: live.clientWorkoutId,
    plan: { name: "Workout" },
    ratings: { difficultyRanking: 6, overallRpe: 6 },
  });
  expect(forJo!.body!.execution.exercises.map((e) => e.sets.length)).toEqual([
    1, 0,
  ]);
  expect(forSam!.body!.ratings).toEqual({
    difficultyRanking: null,
    overallRpe: null,
  });
  expect(forJo!.key).not.toBe(forSam!.key);
  expect(toSentWorkout(start(), times, uuid)).toBeNull();
});

it("reads a wait whose time has run out as expired", () => {
  const partner = { status: "waiting" as const, expiresAt: at(19, 19) };
  expect(shownStatus(partner, Date.parse(at(19, 18)))).toBe("waiting");
  expect(shownStatus(partner, Date.parse(at(19, 19)))).toBe("expired");
  expect(shownStatus({ status: "saved", expiresAt: null }, 0)).toBe("saved");
});

it("keeps a partner's copy in English when another language is on screen (PER-246)", () => {
  const session = ownSession();
  const german = {
    ...session,
    exercises: session.exercises.map((e) => ({
      ...e,
      exerciseName: `DE ${e.exerciseName}`,
      exerciseNameEn: e.exerciseName,
    })),
  };
  const live = startOnePhone(german, [jo], uuid);
  expect(live.exercises.map((e) => e.name)).toEqual([
    "Back Squat",
    "Romanian Deadlift",
  ]);
  // Changing the language mid-workout changes nothing in it.
  expect(followWorkout(live, session, uuid)).toBe(live);
});
