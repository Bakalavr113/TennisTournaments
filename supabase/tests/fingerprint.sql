-- Describes the schema as «what → definition». Reads the catalog only: no rows of any table, no changes.
-- Comments and spaces inside functions do not count.
-- Run in the SQL Editor, save the answer as a file, then: npm run db:compare -- <file>
with ours as (
  select n.oid, n.nspname from pg_namespace n where n.nspname in ('public', 'private')
), facts(what, definition) as (
  select format('column %s.%s.%s', o.nspname, c.relname, a.attname),
         concat_ws(' ', format_type(a.atttypid, a.atttypmod), case when a.attnotnull then 'not null' end,
                   'default ' || pg_get_expr(d.adbin, d.adrelid))
    from pg_class c join ours o on o.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
    where c.relkind in ('r', 'v', 'm')
  union all
  select format('function %s.%s(%s)', o.nspname, p.proname, pg_get_function_identity_arguments(p.oid)),
         concat_ws(' ', 'body', md5(regexp_replace(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'), '\s+', '', 'g')), pg_get_function_result(p.oid),
                   case when p.prosecdef then 'definer' end, array_to_string(p.proconfig, ','),
                   'callable by', nullif(concat_ws(',',
                     case when has_function_privilege('anon', p.oid, 'execute') then 'anon' end,
                     case when has_function_privilege('authenticated', p.oid, 'execute') then 'authenticated' end), ''))
    from pg_proc p join ours o on o.oid = p.pronamespace
  union all
  select format('policy %s.%s «%s»', schemaname, tablename, policyname),
         concat_ws(' ', permissive, cmd, array_to_string(roles, ','), 'using', qual, 'check', with_check)
    from pg_policies where schemaname in ('public', 'private')
  union all
  select format('table %s.%s', o.nspname, c.relname),
         concat_ws(' ', case when c.relrowsecurity then 'rls' else 'NO RLS' end,
           (select string_agg(r || ':' || p, ' ' order by r, p) from unnest(array['anon', 'authenticated']) r,
             unnest(array['select', 'insert', 'update', 'delete']) p where has_table_privilege(r, c.oid, p)))
    from pg_class c join ours o on o.oid = c.relnamespace where c.relkind = 'r'
  union all
  select format('view %s.%s', o.nspname, c.relname),
         md5(regexp_replace(pg_get_viewdef(c.oid), '\s+', ' ', 'g')) || ' ' || coalesce(array_to_string(c.reloptions, ','), '')
    from pg_class c join ours o on o.oid = c.relnamespace where c.relkind in ('v', 'm')
  union all
  select format('constraint %s.%s.%s', o.nspname, c.relname, k.conname), pg_get_constraintdef(k.oid)
    from pg_constraint k join pg_class c on c.oid = k.conrelid join ours o on o.oid = c.relnamespace
    where k.contype <> 'n'
  union all
  select format('index %s.%s', schemaname, indexname), indexdef
    from pg_indexes where schemaname in ('public', 'private')
  union all
  select format('trigger %s.%s on %s.%s', o.nspname, t.tgname, o.nspname, c.relname), pg_get_triggerdef(t.oid) || ' ' || t.tgenabled::text
    from pg_trigger t join pg_class c on c.oid = t.tgrelid join ours o on o.oid = c.relnamespace
    where not t.tgisinternal
  union all
  select format('enum %s.%s', o.nspname, t.typname), string_agg(e.enumlabel, ', ' order by e.enumsortorder)
    from pg_type t join ours o on o.oid = t.typnamespace join pg_enum e on e.enumtypid = t.oid group by 1
)
select json_object_agg(what, definition order by what) as fingerprint from facts;
