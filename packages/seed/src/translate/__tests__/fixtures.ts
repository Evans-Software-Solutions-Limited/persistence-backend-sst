/** Real rows from the library with German that should pass, and a small kit. */

import { cpSync, mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Glossary } from "../checks";
import type { CatalogueRow, Texts } from "../source";
import { paths, readJson } from "../store";

export const DATA = fileURLToPath(new URL("../../../data", import.meta.url));
export const catalogue = readJson(
  paths({ data: DATA }).catalogue,
) as CatalogueRow[];
export const glossary = readJson(paths({ data: DATA }).glossary) as Glossary;

export const english = (name: string): CatalogueRow =>
  catalogue.find((row) => row.name === name)!;

const texts = (
  name: string,
  description: string,
  instructions: string | null,
): Texts => ({
  name,
  description,
  instructions,
  accessibility_modifications: null,
});

/** Keyed by the exact English name. */
export const GOOD: Record<string, Texts> = {
  "Single-arm cable front raise": texts(
    "Einarmiges Frontheben am Kabelzug",
    "Das einarmige Frontheben am Kabelzug ist eine Isolationsübung für den vorderen und mittleren Deltamuskel. Weil jede Seite für sich arbeitet, fördert sie Größe, Kraft und Symmetrie der Schultern. Meist trainierst du sie mit moderaten bis hohen Wiederholungen (8–12+ pro Satz) in einem Oberkörper- oder Schultertraining.",
    "Stell dich mit dem Gesicht zum Kabelzug, das Kabel auf Schulterhöhe. Halte den Griff mit gestrecktem Arm in einer Hand, die Handfläche zeigt zu den Oberschenkeln. Heb den Griff nach vorn und oben bis auf Schulterhöhe, der Arm bleibt gestreckt, und senk ihn dann wieder in die Ausgangsposition. Wechsle die Arme, damit beide Seiten gleich viel arbeiten.",
  ),
  "Side Plank": texts(
    "Seitstütz",
    "Der Seitstütz ist eine isometrische Rumpfübung für die schrägen und tiefen Bauchmuskeln, die seitliche Stabilität und den Halt der Wirbelsäule aufbaut. Du hältst ihn auf Zeit, eine Seite nach der anderen. Oft gehört er zu Programmen für die Rumpfstabilität wie den „Big Three“ von McGill.",
    "Leg dich auf die Seite, die Füße übereinander und die Hände unter den Schultern. Heb die Hüfte vom Boden ab, spann den Rumpf an und halte den Körper in einer geraden Linie. Halte die Position für die gewünschte Zeit, atme ruhig weiter und behalte die Kontrolle. Wechsle die Seite, um die anderen schrägen Bauchmuskeln zu trainieren.",
  ),
  "Holman Left Arm Weighted Half Jack": texts(
    "Holman Halber Hampelmann mit Gewicht, linker Arm",
    "Eine einseitige Kraftübung für Fortgeschrittene: Du hältst eine Kurzhantel in der linken Hand und machst eine halbe Hampelmann-Bewegung. Dabei arbeiten Latissimus und Oberkörper, während der Rumpf stabil bleibt.",
    "Halte eine Kurzhantel in der linken Hand, die Füße stehen schulterbreit. Mach eine halbe Hampelmann-Bewegung, indem du den linken Arm hebst und das rechte Bein vom Boden abhebst. Spann den Rumpf an und halte während der ganzen Bewegung das Gleichgewicht. Senk Arm und Bein kontrolliert in die Ausgangsposition, ohne die Kurzhantel zu schwingen.",
  ),
  "Holman 180 Jump": texts(
    "Holman 180-Grad-Sprung",
    "Spring aus der Viertelkniebeuge explosiv ab, dreh dich in der Luft um 180 Grad und lande weich wieder in der Viertelkniebeuge, bevor du wiederholst. Achte auf schnelle, kraftvolle Sprünge und kontrollierte Landungen, um Kraft und Koordination im Unterkörper aufzubauen.",
    "Beginn in der Viertelkniebeuge, die Füße stehen schulterbreit. Spring explosiv nach oben und dreh dich dabei in der Luft um 180 Grad. Lande weich wieder in der Viertelkniebeuge und fang den Aufprall mit den Beinen ab. Wiederhol das sofort mit schnellen, kontrollierten Bewegungen.",
  ),
  "Dumbbell Bulgarian Split Squat": texts(
    "Bulgarian Split Squat mit Kurzhanteln",
    "Der Bulgarian Split Squat mit Kurzhanteln ist eine einbeinige Kraftübung für Quadrizeps, Gesäß und Beinbeuger. Der hintere Fuß steht erhöht, die Kurzhanteln hängen seitlich. So kannst du viel Gewicht bewegen und stehst meist stabiler als mit der Langhantel. Üblich sind moderate bis hohe Wiederholungen, etwa 8–12 pro Bein, mit mehr Gewicht aber auch weniger.",
    "Stell den hinteren Fuß erhöht auf eine Bank und halte die Kurzhanteln seitlich am Körper. Setz den vorderen Fuß so weit nach vorn, dass das hintere Knie einen 90-Grad-Winkel bildet. Senk den Körper in den Ausfallschritt, der Rücken bleibt gerade und das vordere Knie hinter den Zehen. Drück dich über die vordere Ferse zurück in die Ausgangsposition.",
  ),
  "30 Day Back Barbell Rack Pull": texts(
    "30 Day Back Rack Pull mit Langhantel",
    "Der Rack Pull mit der Langhantel ist ein Teil-Kreuzheben, bei dem die Stange auf Sicherheitsablagen oder Blöcken liegt. Er trainiert mit verkürztem Bewegungsumfang den unteren Rücken und die obere hintere Muskelkette. Du kannst mehr Gewicht bewegen als beim normalen Kreuzheben und stärkst vor allem den Rücken und die vollständige Streckung.",
    null,
  ),
};

/** A folder with its own catalogue and glossary that a test may write to. */
export function makeKit(rows: CatalogueRow[]): string {
  const data = mkdtempSync(join(tmpdir(), "translate-"));
  const at = paths({ data });
  mkdirSync(at.results, { recursive: true });
  cpSync(paths({ data: DATA }).glossary, at.glossary);
  writeFileSync(at.shared, "[]");
  writeFileSync(at.catalogue, JSON.stringify(rows));
  return data;
}
