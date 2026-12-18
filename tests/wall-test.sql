-- "Client A reads Client B" test. Run in the Supabase SQL Editor of the busy-client-app project.
-- It makes test rows, tries to cross the wall, then throws them all away (the final error undoes everything).
-- Pass = every "sees" is 0, every "writes"/"reads PIN" is "refused". Result on 18 Dec 2026 (app screens: Busy company row, dues, ledger, save_document): PASS.
do $$
declare a uuid; b uuid; ua uuid; ub uuid; ca uuid; cb uuid; r jsonb := '{}'; n int;
begin
  insert into clients(name,status) values ('Test A','active') returning id into a;
  insert into clients(name,status) values ('Test B','active') returning id into b;
  insert into client_packs(client_id,pack) values (a,'base'),(a,'sales'),(b,'base'),(b,'sales');
  insert into users(client_id,name,mobile,role) values (a,'Owner A','9000000001','owner') returning id into ua;
  insert into users(client_id,name,mobile,role) values (b,'Owner B','9000000002','owner') returning id into ub;
  insert into pack_access(user_id,client_id,pack) values (ua,a,'sales'),(ub,b,'sales');
  insert into client_busy_companies(client_id,engine,company_code) values (a,'sqlserver','A1') returning id into ca;
  insert into client_busy_companies(client_id,engine,company_code) values (b,'access','B1') returning id into cb;
  insert into busy_accounts(client_id,company_id,code,name) values (a,ca,1,'A party'),(b,cb,1,'B party');
  insert into documents(client_id,kind,party_name) values (a,'quotation','A doc'),(b,'quotation','B doc');
  insert into user_pins(user_id,client_id,pin_hash) values (ua,a,'x'),(ub,b,'y');
  insert into client_payments(client_id,amount,months,paid_on,mode) values (b,100,1,current_date,'upi');
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','app_metadata',json_build_object('client_id',a,'user_id',ua))::text, true);
  execute 'set local role authenticated';
  select count(*) into n from busy_accounts where client_id = a; r := r || jsonb_build_object('A sees own accounts (should be 1)', n);
  select count(*) into n from busy_accounts where client_id = b; r := r || jsonb_build_object('A sees B accounts', n);
  select count(*) into n from documents where client_id = b; r := r || jsonb_build_object('A sees B documents', n);
  select count(*) into n from users where client_id = b; r := r || jsonb_build_object('A sees B users', n);
  select count(*) into n from clients where id = b; r := r || jsonb_build_object('A sees B client row', n);
  select count(*) into n from client_busy_companies where client_id = b; r := r || jsonb_build_object('A sees B Busy company', n);
  select count(*) into n from client_busy_companies where client_id = a; r := r || jsonb_build_object('A sees own Busy company (should be 1)', n);
  select count(*) into n from busy_dues where client_id = b; r := r || jsonb_build_object('A sees B dues', n);
  select jsonb_array_length(coalesce(public.party_ledger(cb, 1)->'rows', '[]')) into n; r := r || jsonb_build_object('A reads B ledger rows', n);
  begin perform public.save_document(jsonb_build_object('company_id', cb, 'party_name', 'sneak via save'), '[{"item_name":"x","qty":1,"rate":1}]'::jsonb);
    r := r || jsonb_build_object('save_document ran', 'yes');
  exception when others then r := r || jsonb_build_object('save_document ran', 'refused: ' || sqlerrm); end;
  begin select count(*) into n from user_pins; r := r || jsonb_build_object('A reads PIN rows', n);
  exception when insufficient_privilege then r := r || jsonb_build_object('A reads PIN rows','refused'); end;
  begin select count(*) into n from client_payments; r := r || jsonb_build_object('A reads payments', n);
  exception when insufficient_privilege then r := r || jsonb_build_object('A reads payments','refused'); end;
  begin perform public.ctl_overview(); r := r || jsonb_build_object('A opens control panel','ALLOWED');
  exception when others then r := r || jsonb_build_object('A opens control panel','refused'); end;
  begin perform public.ctl_people(b); r := r || jsonb_build_object('A lists B people','ALLOWED');
  exception when others then r := r || jsonb_build_object('A lists B people','refused'); end;
  begin insert into documents(client_id,kind,party_name) values (b,'quotation','sneak'); r := r || jsonb_build_object('A writes into B','ALLOWED');
  exception when others then r := r || jsonb_build_object('A writes into B','refused'); end;
  execute 'reset role';
  select count(*) into n from documents where party_name = 'sneak via save' and client_id = b; r := r || jsonb_build_object('save_document row in B (admin check)', n);
  update clients set status = 'trial', trial_ends = current_date - 1 where id = a;
  execute 'set local role authenticated';
  select count(*) into n from busy_accounts where client_id = a; r := r || jsonb_build_object('A trial over sees own accounts (should be 0)', n);
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','app_metadata',json_build_object('client_id',a,'user_id',ub))::text, true);
  execute 'set local role authenticated';
  select count(*) into n from busy_accounts; r := r || jsonb_build_object('Mixed-up token sees accounts', n);
  execute 'reset role';
  raise exception 'WALLTEST %', r;
end $$;
