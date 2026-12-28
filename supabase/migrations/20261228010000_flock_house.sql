-- A flock knows its house by id, and shed_no is the shed inside that house. Before, shed_no counted through all the
-- houses of one bird, so that a change to one house could move the running flock of another.
-- house_id stays null on the flocks written before, until the API has worked their house out from the farm
-- (backend/repositories/manager.js settle); shed_no keeps its old meaning on those.
alter table public.farm_flocks add column if not exists house_id text check (house_id ~ '^[A-Za-z0-9]{1,8}$');

-- A shed holds one flock at a time, whatever bird: by its house, and as before where that is not known yet.
create unique index if not exists farm_flocks_one_in_house on public.farm_flocks (farm_id, house_id, shed_no) where closed_on is null and house_id is not null;
drop index if exists public.farm_flocks_one_running;
create unique index if not exists farm_flocks_one_running on public.farm_flocks (farm_id, bird_type, shed_no) where closed_on is null and house_id is null;
