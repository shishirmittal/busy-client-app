-- 0011: the wall checks ran once per ROW (app.has_pack / app.client_id are functions); on a shop with
-- 18,000 ledger rows that took ~8 s and the app timed out. Wrapping them in (select ...) makes Postgres
-- run each check once per query. Same rules, same tables, no change in who sees what.
do $$
declare p record; q text; w text; sql text;
begin
  for p in select schemaname, tablename, policyname, qual, with_check from pg_policies where schemaname = 'public' loop
    q := p.qual; w := p.with_check;
    if q is not null and q !~ '\(\s*SELECT app\.' then
      q := regexp_replace(q, 'app\.(client_id|user_id|is_owner)\(\)', '(select app.\1())', 'g');
      q := regexp_replace(q, 'app\.has_pack\(([^()]*)\)', '(select app.has_pack(\1))', 'g');
    end if;
    if w is not null and w !~ '\(\s*SELECT app\.' then
      w := regexp_replace(w, 'app\.(client_id|user_id|is_owner)\(\)', '(select app.\1())', 'g');
      w := regexp_replace(w, 'app\.has_pack\(([^()]*)\)', '(select app.has_pack(\1))', 'g');
    end if;
    if q is distinct from p.qual or w is distinct from p.with_check then
      sql := format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
      if q is not null then sql := sql || ' using (' || q || ')'; end if;
      if w is not null then sql := sql || ' with check (' || w || ')'; end if;
      execute sql;
    end if;
  end loop;
end $$;
