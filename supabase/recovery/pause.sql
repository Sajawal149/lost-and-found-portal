-- Run in the CampusFind Supabase SQL Editor as the database owner.
-- Wait for in-flight requests to finish before snapshots or deployment changes.
update campusfind.config set writable=false returning writable;
