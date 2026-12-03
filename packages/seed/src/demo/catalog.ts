/**
 * Static content for the staging demo seed: the demo people, the exercise
 * slots their workouts use, workout templates, food and form copy.
 *
 * Exercise slots name catalogue exercises (system-owned rows from
 * `seed:exercises`) by name, with fallbacks, because ids differ per database
 * and the owner's own personal records rule some exercises out (see
 * runner.ts).
 */

export const EXERCISE_SLOTS = {
  bench: [
    "Barbell Bench Press",
    "Dumbbell Bench Press",
    "Barbell Incline Bench Press (Medium-Grip)",
  ],
  row: ["Bent Over Barbell Row", "Seated Cable Rows", "One-Arm Dumbbell Row"],
  ohp: ["Seated Dumbbell Press", "Cable Rope Face Pull"],
  curl: ["Barbell Curl", "Dumbbell Bicep Curl", "Hammer Curls"],
  triceps: ["Triceps Pushdown", "Triceps Dip", "Close-Grip Bench Press"],
  squat: ["Barbell Squat", "Barbell Full Squat", "Goblet Squat", "Leg Press"],
  rdl: [
    "Romanian Deadlift",
    "Romanian Deadlift With Dumbbells",
    "Lying Leg Curls",
  ],
  lunge: ["Dumbbell Lunges", "Barbell Walking Lunge"],
  calf: ["Standing Dumbbell Calf Raise", "Standing Barbell Calf Raise"],
  pulldown: [
    "Neutral-Grip Lat Pulldown",
    "Full Range-Of-Motion Lat Pulldown",
    "Chin-Up",
  ],
  lateral: ["Side Lateral Raise", "Cable Rope Face Pull"],
  deadlift: [
    "Barbell Deadlift",
    "Sumo Deadlift",
    "Barbell Stiff-Legged Deadlift",
  ],
  hipThrust: ["Barbell Hip Thrust", "Dumbbell Single-Leg Hip Thrust"],
} as const;

export type Slot = keyof typeof EXERCISE_SLOTS;
export type SlotMap = Partial<Record<Slot, string>>;
export const SLOTS = Object.keys(EXERCISE_SLOTS) as Slot[];

export interface ExerciseSpec {
  slot: Slot;
  sets: number;
  reps: number;
  /** Working weight in week 0 for a strength factor of 1. */
  kg: number;
  /** Added per week of training. */
  incKg: number;
  rest: number;
}

export interface WorkoutSpec {
  key: string;
  name: string;
  description: string;
  minutes: number;
  exercises: ExerciseSpec[];
}

const ex = (
  slot: Slot,
  sets: number,
  reps: number,
  kg: number,
  incKg: number,
  rest = 90,
): ExerciseSpec => ({ slot, sets, reps, kg, incKg, rest });

export const WORKOUTS = {
  upperA: {
    key: "upper-a",
    name: "Upper A — Strength",
    description: "Heavy press and row, then arms.",
    minutes: 60,
    exercises: [
      ex("bench", 4, 6, 72.5, 1.25, 150),
      ex("row", 4, 8, 62.5, 1.25, 120),
      ex("ohp", 3, 10, 22, 0.5),
      ex("curl", 3, 10, 30, 0.5, 60),
      ex("triceps", 3, 12, 25, 0.5, 60),
    ],
  },
  lowerA: {
    key: "lower-a",
    name: "Lower A — Squat",
    description: "Squat focus with hinge and single-leg work.",
    minutes: 65,
    exercises: [
      ex("squat", 4, 5, 95, 2.5, 180),
      ex("rdl", 3, 8, 80, 1.25, 120),
      ex("lunge", 3, 10, 20, 0.5),
      ex("calf", 3, 12, 24, 0.5, 60),
    ],
  },
  upperB: {
    key: "upper-b",
    name: "Upper B — Volume",
    description: "Vertical pull, higher-rep press, shoulders.",
    minutes: 55,
    exercises: [
      ex("pulldown", 4, 10, 57.5, 1.25),
      ex("bench", 3, 10, 62.5, 1.25, 120),
      ex("lateral", 3, 12, 9, 0.25, 60),
      ex("curl", 3, 12, 27.5, 0.5, 60),
      ex("triceps", 3, 10, 27.5, 0.5, 60),
    ],
  },
  lowerB: {
    key: "lower-b",
    name: "Lower B — Deadlift",
    description: "Deadlift focus, squat volume, glutes.",
    minutes: 60,
    exercises: [
      ex("deadlift", 3, 5, 130, 2.5, 180),
      ex("squat", 3, 8, 80, 2.5, 150),
      ex("hipThrust", 3, 10, 100, 2.5),
      ex("calf", 3, 15, 22, 0.5, 60),
    ],
  },
  fullA: {
    key: "full-a",
    name: "Full Body A",
    description: "Squat, press, row: the three big patterns.",
    minutes: 50,
    exercises: [
      ex("squat", 3, 8, 60, 2.5, 150),
      ex("bench", 3, 8, 50, 1.25, 120),
      ex("row", 3, 10, 45, 1.25),
      ex("calf", 2, 15, 16, 0.5, 60),
    ],
  },
  fullB: {
    key: "full-b",
    name: "Full Body B",
    description: "Hinge, vertical pull, shoulders and arms.",
    minutes: 50,
    exercises: [
      ex("rdl", 3, 10, 50, 1.25, 120),
      ex("pulldown", 3, 10, 42.5, 1.25),
      ex("ohp", 3, 10, 14, 0.5),
      ex("lunge", 2, 10, 12, 0.5),
      ex("curl", 2, 12, 20, 0.5, 60),
    ],
  },
} satisfies Record<string, WorkoutSpec>;

export type WorkoutKey = keyof typeof WORKOUTS;

export interface DemoPerson {
  key: string;
  fullName: string;
  gender: "male" | "female";
  heightCm: number;
  startWeightKg: number;
  dateOfBirth: string;
  fitnessLevel: "beginner" | "intermediate" | "advanced";
}

export const DEMO_COACH: DemoPerson = {
  key: "coach",
  fullName: "Alex Rivera",
  gender: "female",
  heightCm: 170,
  startWeightKg: 64,
  dateOfBirth: "1988-04-12",
  fitnessLevel: "advanced",
};

/**
 * The owner's coaching clients, one per state the coach screens need. The
 * order is the order they appear in the plan.
 */
export const CLIENT_SCENARIOS = [
  "on_track",
  "behind_training",
  "over_calories",
  "check_in_review",
  "first_week",
  "invited",
] as const;
export type ClientScenario = (typeof CLIENT_SCENARIOS)[number];

export const DEMO_CLIENTS: Record<
  ClientScenario,
  DemoPerson & { goal: string }
> = {
  on_track: {
    key: "sam",
    fullName: "Sam Carter",
    gender: "male",
    heightCm: 181,
    startWeightKg: 88.4,
    dateOfBirth: "1992-06-03",
    fitnessLevel: "intermediate",
    goal: "Drop to 82 kg and keep my strength",
  },
  behind_training: {
    key: "priya",
    fullName: "Priya Shah",
    gender: "female",
    heightCm: 165,
    startWeightKg: 61.2,
    dateOfBirth: "1995-09-21",
    fitnessLevel: "intermediate",
    goal: "First pull-up and a 100 kg deadlift",
  },
  over_calories: {
    key: "marcus",
    fullName: "Marcus Bell",
    gender: "male",
    heightCm: 176,
    startWeightKg: 94.8,
    dateOfBirth: "1986-01-30",
    fitnessLevel: "beginner",
    goal: "Lose 10 kg before the summer",
  },
  check_in_review: {
    key: "ellie",
    fullName: "Ellie Morgan",
    gender: "female",
    heightCm: 168,
    startWeightKg: 67.5,
    dateOfBirth: "1990-11-08",
    fitnessLevel: "intermediate",
    goal: "Build strength for a half marathon",
  },
  first_week: {
    key: "tom",
    fullName: "Tom Reid",
    gender: "male",
    heightCm: 184,
    startWeightKg: 79.1,
    dateOfBirth: "1999-03-14",
    fitnessLevel: "beginner",
    goal: "Get into a routine and put on muscle",
  },
  invited: {
    key: "jordan",
    fullName: "Jordan Lee",
    gender: "female",
    heightCm: 172,
    startWeightKg: 70,
    dateOfBirth: "1994-07-19",
    fitnessLevel: "beginner",
    goal: "Feel stronger and sleep better",
  },
};

export const demoEmail = (key: string) => `demo+${key}@persistence.test`;
export const demoUsername = (key: string) => `pdemo_${key}`;

export type MealSlot = "breakfast" | "lunch" | "snack" | "dinner";

export interface FoodLine {
  name: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

const food = (
  name: string,
  kcal: number,
  proteinG: number,
  carbsG: number,
  fatG: number,
): FoodLine => ({ name, kcal, proteinG, carbsG, fatG });

export const FOODS: Record<MealSlot, FoodLine[]> = {
  breakfast: [
    food("Greek yoghurt, berries & granola", 420, 32, 48, 12),
    food("Scrambled eggs on sourdough", 480, 28, 38, 22),
    food("Porridge with banana & honey", 450, 16, 78, 9),
  ],
  lunch: [
    food("Chicken & avocado wrap", 610, 42, 52, 24),
    food("Tuna pasta salad", 580, 38, 64, 16),
    food("Lentil & feta salad", 520, 26, 48, 22),
  ],
  snack: [
    food("Protein shake", 220, 40, 8, 3),
    food("Apple & peanut butter", 260, 7, 28, 14),
    food("Cottage cheese & pineapple", 190, 22, 18, 3),
  ],
  dinner: [
    food("Salmon, rice & greens", 690, 45, 68, 24),
    food("Beef chilli with rice", 720, 48, 76, 20),
    food("Chicken stir-fry with noodles", 650, 44, 72, 16),
    food("Veggie curry & naan", 640, 18, 86, 24),
  ],
};

export const MEAL_SLOTS: MealSlot[] = ["breakfast", "lunch", "snack", "dinner"];

/** A coach form question, in the shape `coach_form_versions.questions` holds. */
export interface FormQuestion {
  id: string;
  type:
    | "short_text"
    | "long_text"
    | "number"
    | "scale"
    | "single_choice"
    | "multiple_choice"
    | "photo"
    | "yes_no";
  prompt: string;
  required: boolean;
  options?: string[];
  min?: number;
  max?: number;
  unit?: string;
  help?: string;
  detailsIfYes?: boolean;
}

export const WEEKLY_CHECK_IN: FormQuestion[] = [
  {
    id: "weight",
    type: "number",
    prompt: "Average morning weight this week",
    required: false,
    min: 30,
    max: 300,
    unit: "kg",
  },
  { id: "energy", type: "scale", prompt: "Energy this week", required: true },
  { id: "sleep", type: "scale", prompt: "Sleep quality", required: true },
  {
    id: "sessions",
    type: "number",
    prompt: "Sessions completed",
    required: true,
    min: 0,
    max: 14,
  },
  {
    id: "win",
    type: "short_text",
    prompt: "Biggest win this week",
    required: true,
  },
  {
    id: "struggle",
    type: "long_text",
    prompt: "Anything you struggled with?",
    required: false,
  },
  {
    id: "pain",
    type: "yes_no",
    prompt: "Any pain or injury?",
    required: true,
    detailsIfYes: true,
  },
  {
    id: "photos",
    type: "photo",
    prompt: "Progress photos (front, side, back)",
    required: false,
  },
];

export const STARTER_FORM: FormQuestion[] = [
  {
    id: "goal",
    type: "single_choice",
    prompt: "What's your main goal?",
    required: true,
    options: ["Lose fat", "Build muscle", "Get stronger", "General health"],
  },
  {
    id: "experience",
    type: "single_choice",
    prompt: "How long have you been training?",
    required: true,
    options: ["Under 1 year", "1–3 years", "3+ years"],
  },
  {
    id: "days",
    type: "number",
    prompt: "How many days a week can you train?",
    required: true,
    min: 1,
    max: 7,
  },
  {
    id: "injuries",
    type: "long_text",
    prompt: "Any injuries or medical conditions I should know about?",
    required: false,
  },
  {
    id: "equipment",
    type: "multiple_choice",
    prompt: "What equipment do you have access to?",
    required: true,
    options: ["Full gym", "Dumbbells at home", "Resistance bands", "None"],
  },
];

export const RESOURCE_LINKS = [
  {
    key: "eatwell",
    title: "The Eatwell Guide (NHS)",
    url: "https://www.nhs.uk/live-well/eat-well/food-guidelines-and-food-labels/the-eatwell-guide/",
  },
  {
    key: "activity",
    title: "Physical activity guidelines for adults (NHS)",
    url: "https://www.nhs.uk/live-well/exercise/exercise-guidelines/physical-activity-guidelines-for-adults-aged-19-to-64/",
  },
  {
    key: "sleep",
    title: "How to fall asleep faster and sleep better (NHS)",
    url: "https://www.nhs.uk/every-mind-matters/mental-health-issues/sleep/",
  },
  {
    key: "water",
    title: "Water, drinks and your health (NHS)",
    url: "https://www.nhs.uk/live-well/eat-well/food-guidelines-and-food-labels/water-drinks-nutrition/",
  },
] as const;
