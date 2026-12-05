create or replace function public.join_room_by_code(p_code text,p_user_id uuid,p_display_name text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_room public.rooms%rowtype; v_player public.room_players%rowtype; v_seat integer;
begin
 if p_display_name is null or length(trim(p_display_name))=0 then raise exception 'DISPLAY_NAME_REQUIRED'; end if;
 select * into v_room from public.rooms where code=upper(trim(p_code)) for update;
 if not found or v_room.status<>'lobby' then raise exception 'ROOM_NOT_FOUND_OR_CLOSED'; end if;
 select * into v_player from public.room_players where room_id=v_room.id and user_id=p_user_id;
 if found then return jsonb_build_object('room',to_jsonb(v_room),'player',to_jsonb(v_player),'already_joined',true); end if;
 select coalesce(max(seat_no),0)+1 into v_seat from public.room_players where room_id=v_room.id;
 insert into public.room_players(room_id,user_id,display_name,seat_no) values(v_room.id,p_user_id,left(trim(p_display_name),24),v_seat) returning * into v_player;
 insert into public.room_events(room_id,event_type,payload) values(v_room.id,'player_joined',jsonb_build_object('displayName',v_player.display_name,'seatNo',v_player.seat_no));
 return jsonb_build_object('room',to_jsonb(v_room),'player',to_jsonb(v_player),'already_joined',false);
end; $$;
revoke all on function public.join_room_by_code(text,uuid,text) from public,anon,authenticated;
grant execute on function public.join_room_by_code(text,uuid,text) to service_role;
