-- CNEP: datos privados. Solo la función Edge usa service_role.
create table public.cnep_requests (
 id uuid primary key default gen_random_uuid(),
 nombre text not null check (length(nombre) between 5 and 120),
 celular text unique check (celular ~ '^9[0-9]{8}$'),
 correo text not null default '' check (length(correo) <= 180),
 region text not null check (length(region) between 2 and 40),
 ciudad text not null check (length(ciudad) between 2 and 100),
 perfil text not null check (length(perfil) between 2 and 100),
 nivel text not null check (nivel in ('Ingeniero','Titulado','Bachiller','Empírico','Estudiante','Empresa')),
 especialidad text not null check (length(especialidad) between 2 and 180),
 experiencia text not null default '' check (length(experiencia) <= 60),
 publicar boolean not null default false,
 estado text not null default 'pendiente' check (estado in ('pendiente','aprobado','rechazado')),
 created_at timestamptz not null default now(),
 decided_at timestamptz,
 decided_by uuid,
 consent_at timestamptz not null default now(),
 source text not null default 'web',
 ip_hash text
);
create index cnep_requests_state_date on public.cnep_requests (estado,created_at desc);
create index cnep_requests_rate on public.cnep_requests (ip_hash,created_at desc);
create table public.cnep_admin (
 email text primary key,
 user_id uuid unique references auth.users(id),
 setup_hash text,
 setup_expires_at timestamptz,
 setup_claimed_at timestamptz
);
create table public.cnep_audit (
 id bigint generated always as identity primary key,
 request_id uuid not null references public.cnep_requests(id),
 actor uuid not null,
 decision text not null,
 created_at timestamptz not null default now()
);
alter table public.cnep_requests enable row level security;
alter table public.cnep_admin enable row level security;
alter table public.cnep_audit enable row level security;
revoke all on public.cnep_requests,public.cnep_admin,public.cnep_audit from anon,authenticated;
grant all on public.cnep_requests,public.cnep_admin,public.cnep_audit to service_role;
grant usage,select on sequence public.cnep_audit_id_seq to service_role;

create function public.cnep_submit(p_data jsonb,p_ip text) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare v_id uuid;
begin
 -- Transacción y bloqueo por IP: limita envíos concurrentes, sin guardar IP sin hash.
 perform pg_advisory_xact_lock(hashtextextended(p_ip,0));
 if exists(select 1 from public.cnep_requests where id=(p_data->>'id')::uuid) then
   return jsonb_build_object('ok',true);
 end if;
 if (select count(*) from public.cnep_requests where ip_hash=p_ip and created_at>now()-interval '1 hour') >= 12 then
   raise exception 'RATE_LIMIT';
 end if;
 insert into public.cnep_requests(id,nombre,celular,correo,region,ciudad,perfil,nivel,especialidad,experiencia,publicar,source,ip_hash)
 values((p_data->>'id')::uuid,p_data->>'nombre',p_data->>'celular',p_data->>'correo',p_data->>'region',p_data->>'ciudad',p_data->>'perfil',p_data->>'nivel',p_data->>'especialidad',p_data->>'experiencia',(p_data->>'publicar')::boolean,p_data->>'source',p_ip)
 on conflict(celular) do nothing returning id into v_id;
 -- No revela si el teléfono ya está inscrito ni su estado.
 return jsonb_build_object('ok',true);
end $$;
create function public.cnep_decide(p_id uuid,p_actor uuid,p_decision text,p_nivel text) returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
 if not exists(select 1 from public.cnep_admin where user_id=p_actor) then raise exception 'FORBIDDEN'; end if;
 if p_decision not in ('aprobado','rechazado') then raise exception 'BAD_DECISION'; end if;
 update public.cnep_requests set estado=p_decision,nivel=p_nivel,decided_at=now(),decided_by=p_actor
 where id=p_id and estado='pendiente';
 if not found then raise exception 'NOT_PENDING'; end if;
 insert into public.cnep_audit(request_id,actor,decision) values(p_id,p_actor,p_decision);
 return jsonb_build_object('ok',true);
end $$;
revoke execute on function public.cnep_submit(jsonb,text),public.cnep_decide(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.cnep_submit(jsonb,text),public.cnep_decide(uuid,uuid,text,text) to service_role;
