create or replace function private.finalize_guess_round(p_turn_id uuid,p_timed_out boolean default false)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_turn public.game_turns%rowtype;
 v_word text;
 v_now timestamptz:=now();
 v_correct_count integer:=0;
 v_wrong_count integer:=0;
 v_failed_attempt_no integer:=0;
 v_player record;
 v_advance jsonb;
begin
 select * into v_turn from public.game_turns where id=p_turn_id for update;
 if not found then raise exception 'TURN_NOT_FOUND'; end if;
 if v_turn.status not in ('guessing','clue') then return jsonb_build_object('status',v_turn.status,'already_finalized',true); end if;
 select w.normalized_word into v_word from public.secret_word_choices c join public.word_options w on w.id=c.word_option_id where c.id=v_turn.secret_choice_id;
 if v_word is null then raise exception 'SECRET_WORD_MISSING'; end if;
 update public.private_answers a set is_correct=(private.normalize_guess(a.answer_text)=private.normalize_guess(v_word)),revealed_at=v_now
 where a.turn_id=p_turn_id and a.guess_round=v_turn.guess_round and a.revealed_at is null;
 select count(*) into v_correct_count from public.private_answers where turn_id=p_turn_id and guess_round=v_turn.guess_round and is_correct=true;
 select case when v_correct_count=0 and exists(select 1 from public.private_answers where turn_id=p_turn_id and guess_round=v_turn.guess_round and is_correct=false) then 1 else 0 end into v_wrong_count;
 for v_player in select player_id from public.private_answers where turn_id=p_turn_id and guess_round=v_turn.guess_round and is_correct=true loop
  update public.room_players set score=score+1 where id=v_player.player_id;
 end loop;
 if v_wrong_count>0 then
  v_failed_attempt_no:=v_turn.failed_attempts+1;
  update public.room_players set score=score+v_failed_attempt_no where id=v_turn.proposer_player_id;
 end if;
 update public.game_turns set failed_attempts=failed_attempts+v_wrong_count where id=p_turn_id;
 insert into public.room_events(room_id,event_type,payload) values(v_turn.room_id,'answers_revealed',jsonb_build_object('round',v_turn.round_no,'turn',v_turn.turn_no,'guessRound',v_turn.guess_round,'correctCount',v_correct_count,'wrongCount',v_wrong_count));
 if v_correct_count>0 or p_timed_out then
  update public.game_turns set status=case when p_timed_out and v_correct_count=0 then 'expired' else 'revealed' end,revealed_at=v_now where id=p_turn_id;
  v_advance:=private.advance_game_turn(v_turn.room_id);
  return jsonb_build_object('status',v_advance->>'status','correctCount',v_correct_count,'wrongCount',v_wrong_count,'failedAttemptPoints',case when v_wrong_count>0 then v_failed_attempt_no else 0 end,'advance',v_advance);
 end if;
 update public.game_turns set status='clue',guess_round=guess_round+1 where id=p_turn_id;
 return jsonb_build_object('status','clue','nextGuessRound',v_turn.guess_round+1,'correctCount',0,'wrongCount',v_wrong_count,'failedAttemptPoints',v_failed_attempt_no);
end;
$$;