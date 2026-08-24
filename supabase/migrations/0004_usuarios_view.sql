create view usuarios_publicos as
select id, email from auth.users;

-- As with the table/function grants in earlier migrations, expose this view
-- to the Data API roles explicitly so `supabase-js` (as `authenticated`) can
-- select from it via PostgREST.
grant select on usuarios_publicos to authenticated;
