-- Rolls back 20261224193000_onboarding_language_and_health_pages.sql.
--
-- Only once no released app sends the two pages. Until then, keep the server's
-- wider list and `forApp`: a server without them hands an added page name to
-- apps that have no such screen, and refuses their saves. While both pages are
-- live, take them out of the app and leave the database as it is.
--
-- Journeys stopped on an added page move to the next page the old list has, and
-- the added names leave the completed and skipped lists. Safe to run twice.

UPDATE public.onboarding_states
SET current_page = CASE current_page
      WHEN 'language' THEN 'welcome'
      WHEN 'health' THEN 'role'
      ELSE current_page
    END,
    completed_pages = array_remove(array_remove(completed_pages, 'language'), 'health'),
    skipped_pages = array_remove(array_remove(skipped_pages, 'language'), 'health')
WHERE current_page IN ('language', 'health')
   OR completed_pages && ARRAY['language', 'health']::text[]
   OR skipped_pages && ARRAY['language', 'health']::text[];

ALTER TABLE public.onboarding_states
  DROP CONSTRAINT IF EXISTS onboarding_states_page_check,
  DROP CONSTRAINT IF EXISTS onboarding_states_completed_pages_check,
  DROP CONSTRAINT IF EXISTS onboarding_states_skipped_pages_check;

ALTER TABLE public.onboarding_states
  ADD CONSTRAINT onboarding_states_page_check CHECK (
    current_page IN ('welcome', 'profile', 'role', 'habits', 'nutrition', 'train', 'recommendation')
  ),
  ADD CONSTRAINT onboarding_states_completed_pages_check CHECK (
    completed_pages <@ ARRAY['welcome', 'profile', 'role', 'habits', 'nutrition', 'train', 'recommendation']::text[]
  ),
  ADD CONSTRAINT onboarding_states_skipped_pages_check CHECK (
    skipped_pages <@ ARRAY['welcome', 'profile', 'role', 'habits', 'nutrition', 'train', 'recommendation']::text[]
  );
