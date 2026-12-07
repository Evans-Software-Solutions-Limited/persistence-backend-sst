import { CoachLibraryContainer } from "@/ui/containers/CoachLibraryContainer";

/**
 * Library tab — coach mode only (PER-129 K shell, canvas C10g). Segments
 * Workouts · Programmes · Exercises · Meals · Resources · Forms, and the
 * library-wide search (PER-198, C5c); `?segment=` picks one.
 * Hidden (href: null) in athlete mode by `<TabsLayout>`.
 */
export default function LibraryTab() {
  return <CoachLibraryContainer />;
}
