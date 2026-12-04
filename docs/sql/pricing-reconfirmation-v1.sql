-- Preserve original request; use explicitly reconfirmed policy when present.
-- Existing requests and deliveries are unchanged; absent policies remain null.
create or replace function chauffeur.confirmation_snapshot_v1(p_reservation_id uuid,p_payment_method text)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'reference',r.reference,'name',r.customer_name,'email',r.customer_email,
    'total',r.quoted_total,'taxIncluded',r.tax_included,'quoteRequired',r.quote_required,'options',r.options,
    'paymentMethod',p_payment_method,'updatedAt',r.updated_at,
    'preferredLocale',case when r.request_payload->>'preferredLocale'='ko' then 'ko' else 'en' end,
    'additionalPricingPolicy',coalesce(r.request_payload#>'{pricingReconfirmation,policy}',r.request_payload->'additionalPricingPolicy'),
    'journeys',coalesce((select jsonb_agg(jsonb_build_object(
      'date',d.service_date,'time',to_char(d.pickup_time,'HH24:MI'),'service',d.service_code,
      'vehicle',d.vehicle_class,'pickup',d.pickup_address,'destination',d.destination_address,
      'pickupPlace',d.pickup_place,'destinationPlace',d.destination_place,'stops',d.stops,
      'flight',d.flight_number,'total',d.quoted_amount
    ) order by d.position) from chauffeur.reservation_days d where d.reservation_id=r.id),'[]'::jsonb)
  ) from chauffeur.reservations r where r.id=p_reservation_id;
$$;
revoke all on function chauffeur.confirmation_snapshot_v1(uuid,text) from public,anon,authenticated;
grant execute on function chauffeur.confirmation_snapshot_v1(uuid,text) to service_role;


create or replace function chauffeur.record_pricing_reconfirmation_v1(
 p_reservation_id uuid,p_expected_updated_at timestamptz,p_actor_user_id uuid,
 p_policy jsonb,p_channel text,p_evidence text,p_draft_id text
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare r chauffeur.reservations%rowtype; previous jsonb; actual_days jsonb; proposed_days jsonb; revision jsonb;
begin
 if not exists(select 1 from chauffeur.staff_members where user_id=p_actor_user_id and active and role in ('owner','admin','operator')) then return jsonb_build_object('ok',false,'reason','forbidden'); end if;
 select * into r from chauffeur.reservations where id=p_reservation_id for update;
 if not found then return jsonb_build_object('ok',false,'reason','not_found'); end if;
 if r.updated_at is distinct from p_expected_updated_at then return jsonb_build_object('ok',false,'reason','stale'); end if;
 if r.status not in ('requested','reviewing','quoted','awaiting_deposit') or exists(select 1 from chauffeur.confirmation_deliveries where reservation_id=r.id) then return jsonb_build_object('ok',false,'reason','locked'); end if;
 previous:=coalesce(r.request_payload#>'{pricingReconfirmation,policy}',r.request_payload->'additionalPricingPolicy');
 if jsonb_typeof(previous) is distinct from 'object' or jsonb_typeof(p_policy) is distinct from 'object' or p_policy->>'acknowledgementMethod' is distinct from 'staff_recorded' or p_policy->'acknowledged' is distinct from 'true'::jsonb or jsonb_typeof(p_policy->'days') is distinct from 'array' or jsonb_typeof(p_policy->'reconfirmedTerms') is distinct from 'object'
   or p_channel is null or p_channel not in ('email','messenger','phone') or coalesce(length(trim(p_evidence)),0) not between 8 and 500 or coalesce(p_draft_id,'') !~ '^[a-f0-9]{64}$' then return jsonb_build_object('ok',false,'reason','invalid'); end if;
 select jsonb_agg(jsonb_build_object('date',d.service_date,'vehicle',d.vehicle_class,'service',d.service_code) order by d.position) into actual_days from chauffeur.reservation_days d where d.reservation_id=r.id;
 select jsonb_agg(jsonb_build_object('date',x.value->>'date','vehicle',x.value->>'vehicle','service',x.value->>'service') order by x.ordinality) into proposed_days from jsonb_array_elements(p_policy->'days') with ordinality x;
 if actual_days is null or actual_days is distinct from proposed_days then return jsonb_build_object('ok',false,'reason','stale'); end if;
 revision:=jsonb_build_object('policy',p_policy,'channel',p_channel,'evidence',trim(p_evidence),'draftId',p_draft_id,'recordedAt',now(),'actorUserId',p_actor_user_id);
 update chauffeur.reservations set request_payload=jsonb_set(request_payload,'{pricingReconfirmation}',revision,true),updated_at=now() where id=r.id;
 insert into chauffeur.audit_events(reservation_id,actor_user_id,event_type,metadata) values(r.id,p_actor_user_id,'reservation.pricing_reconfirmed',jsonb_build_object('previousPolicy',previous,'previousRevision',r.request_payload->'pricingReconfirmation','revision',revision));
 return jsonb_build_object('ok',true);
end;
$$;
revoke all on function chauffeur.record_pricing_reconfirmation_v1(uuid,timestamptz,uuid,jsonb,text,text,text) from public,anon,authenticated;
grant execute on function chauffeur.record_pricing_reconfirmation_v1(uuid,timestamptz,uuid,jsonb,text,text,text) to service_role;
