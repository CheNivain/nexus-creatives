-- Lock the parent before counting to serialize competing quota claims.
create function enforce_allowance() returns trigger language plpgsql as $$
declare p plans;
begin
 select l.* into strict p from businesses b join plans l on b.plan_id=l.id where b.id=new.business_id for update of b;
 if tg_table_name='members' then
  if (select count(*) from members where business_id=new.business_id)>=p.staff_limit then raise exception 'Staff allowance reached'; end if;
 elsif tg_table_name='files' then
  if new.size+(select coalesce(sum(size),0) from files where business_id=new.business_id)>p.storage_limit then raise exception 'Storage allowance reached'; end if;
 elsif tg_table_name='requests' then
  if (select count(*) from requests where business_id=new.business_id and created_at>=date_trunc('month',now(),'Asia/Colombo'))>=p.request_limit then raise exception 'Monthly request allowance reached'; end if;
 end if;
 return new;
end $$;
create trigger staff_limit before insert on members for each row execute function enforce_allowance();
create trigger storage_limit before insert on files for each row execute function enforce_allowance();
create trigger request_limit before insert on requests for each row execute function enforce_allowance();
create function prevent_audit_edits() returns trigger language plpgsql as $$
begin raise exception 'Audit records cannot be changed'; end $$;
create trigger audit_guard before update or delete on audit_logs for each row execute function prevent_audit_edits();
