-- S4.8b: a recovery job has no user actor. A system-written status row keeps its meaning (actor_id NULL,
-- note prefixed "system:"); every user-written row still names its acting user.
ALTER TABLE booking_status_history ALTER COLUMN actor_id DROP NOT NULL;
ALTER TABLE booking_status_history DROP CONSTRAINT IF EXISTS booking_status_history_actor_or_system;
ALTER TABLE booking_status_history ADD CONSTRAINT booking_status_history_actor_or_system
  CHECK (actor_id IS NOT NULL OR note LIKE 'system:%');
