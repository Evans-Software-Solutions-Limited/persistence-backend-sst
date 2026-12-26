-- PER-242: two more onboarding pages. 'language' (language and country) comes
-- before 'welcome'; 'health' (connect health data) comes after 'profile'.
--
-- Idempotent: each check is dropped and re-created with the wider list, so a
-- re-run changes nothing. The new list holds every old name, so every existing
-- row still passes. Finished and dismissed journeys are not touched.
-- Deploy before the app build that sends either page.

ALTER TABLE public.onboarding_states
  DROP CONSTRAINT IF EXISTS onboarding_states_page_check,
  DROP CONSTRAINT IF EXISTS onboarding_states_completed_pages_check,
  DROP CONSTRAINT IF EXISTS onboarding_states_skipped_pages_check;

ALTER TABLE public.onboarding_states
  ADD CONSTRAINT onboarding_states_page_check CHECK (
    current_page IN ('language', 'welcome', 'profile', 'health', 'role', 'habits', 'nutrition', 'train', 'recommendation')
  ),
  ADD CONSTRAINT onboarding_states_completed_pages_check CHECK (
    completed_pages <@ ARRAY['language', 'welcome', 'profile', 'health', 'role', 'habits', 'nutrition', 'train', 'recommendation']::text[]
  ),
  ADD CONSTRAINT onboarding_states_skipped_pages_check CHECK (
    skipped_pages <@ ARRAY['language', 'welcome', 'profile', 'health', 'role', 'habits', 'nutrition', 'train', 'recommendation']::text[]
  );
