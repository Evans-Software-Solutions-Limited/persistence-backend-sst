-- Rollback for 20261129224153_chat_push_devices.sql (PER-153).
--
-- ⚠ Roll back the core deploy FIRST: `POST /chat/devices`,
-- `POST /chat/devices/remove` and `POST /chat/devices/release` read and write
-- this table. Dropping it forgets which user holds each phone's push device.
-- The devices stay registered in Stream; a phone that signs out afterwards
-- can no longer release its token through the server (the app still removes
-- it from Stream itself when connected), until the migration is re-applied
-- and the phone registers again.
DROP TABLE IF EXISTS chat_push_devices;
