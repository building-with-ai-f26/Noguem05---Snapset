-- Lets the live database accept every machine in machines.js, not just the original 6.
-- NOT run yet. Back up first (node scripts/backup-db.js), then run once in Supabase: SQL Editor -> paste -> Run.
-- Safe for existing rows: the 6 original names are still in the list.

alter table public.logs drop constraint logs_machine_check;
alter table public.logs add constraint logs_machine_check check (machine in (
    'Leg Press','Leg Extension','Seated Leg Curl','Lying Leg Curl',
    'Hip Abductor / Adductor','Multi-Hip','Glute Kickback Machine',
    'Hip Thrust Machine','Calf Raise Machine','Calf Extension','Hack Squat',
    'Chest Press','Incline Chest Press','Pec Fly / Rear Delt','Lat Pulldown',
    'Seated Row','T-Bar Row','Pullover Machine','Back Extension',
    'Dip/Chin Assist','Shoulder Press','Lateral Raise Machine','Biceps Curl',
    'Triceps Extension','Triceps Press','Abdominal Crunch','Rotary Torso',
    'Captain''s Chair','Ab Coaster','Decline Sit-up Bench','Cable Tower',
    'Smith Machine'));

-- Check: should list the new constraint
select conname, pg_get_constraintdef(oid) from pg_constraint where conname = 'logs_machine_check';
