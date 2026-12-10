import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const corsHeaders={"Access-Control-Allow-Origin":Deno.env.get("APP_ORIGIN")??"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:corsHeaders});
 if(req.method!=="POST")return json({error:"Metodo non consentito"},405);
 const url=Deno.env.get("SUPABASE_URL"),anonKey=Deno.env.get("SUPABASE_ANON_KEY"),serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anonKey||!serviceKey)return json({error:"Configurazione server incompleta"},500);
 const authHeader=req.headers.get("Authorization");if(!authHeader)return json({error:"Autenticazione richiesta"},401);
 const userClient=createClient(url,anonKey,{global:{headers:{Authorization:authHeader}},auth:{persistSession:false,autoRefreshToken:false}});
 const token=authHeader.startsWith("Bearer ") ? authHeader.slice(7) : authHeader;
 const {data:{user},error:authError}=await userClient.auth.getUser(token);
 if(authError||!user)return json({error:"Sessione non valida"},401);
 const admin=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
 let input:{action?:string;[key:string]:unknown};try{input=await req.json()}catch{return json({error:"JSON non valido"},400)}


 if(input.action==="create_room"){
  const displayName=String(input.displayName??"").trim().slice(0,24),requestedTimer=Number(input.timerSeconds??120),timerSeconds=[60,120,180,240,300].includes(requestedTimer)?requestedTimer:120;
  if(!displayName)return json({error:"Nome giocatore obbligatorio"},400);
  
  let room:{id:string;code:string;status:string;timer_seconds:number}|null=null;let lastError:{code?:string}|null=null;
  for(let i=0;i<4;i++){const code=crypto.randomUUID().replaceAll("-","").slice(0,6).toUpperCase();const r=await admin.from("rooms").insert({code,host_user_id:user.id,timer_seconds:timerSeconds}).select("id,code,status,timer_seconds").single();if(!r.error){room=r.data;lastError=null;break}lastError=r.error;if(r.error.code!=="23505")break}
  if(!room){console.error("create_room failed",lastError?.code);return json({error:"Non è stato possibile creare la stanza. Riprova."},500)}
  const {error:playerError}=await admin.from("room_players").insert({room_id:room.id,user_id:user.id,display_name:displayName,seat_no:1});
  if(playerError){await admin.from("rooms").delete().eq("id",room.id);console.error("room player insert failed",playerError.code);return json({error:"Non è stato possibile aggiungere il giocatore alla stanza."},500)}
  await admin.from("room_events").insert({room_id:room.id,event_type:"room_created",payload:{code:room.code,displayName}});
  return json({room});
 }
 if(input.action==="join_room"){
  const code=String(input.code??"").trim().toUpperCase(),displayName=String(input.displayName??"").trim().slice(0,24);
  if(!/^[A-Z0-9]{6}$/.test(code))return json({error:"Inserisci un codice stanza valido di 6 caratteri."},400);
  if(!displayName)return json({error:"Inserisci il tuo nome."},400);
  const {data,error}=await admin.rpc("join_room_by_code",{p_code:code,p_user_id:user.id,p_display_name:displayName});
  if(error){
   if(error.message.includes("ROOM_NOT_FOUND_OR_CLOSED"))return json({error:"Stanza non trovata oppure partita già iniziata."},404);
   if(error.message.includes("DISPLAY_NAME_REQUIRED"))return json({error:"Inserisci il tuo nome."},400);
   if(error.message.includes("PLAYER_ALREADY_LEFT"))return json({error:"Hai già lasciato questa partita e non puoi rientrare."},403);
   console.error("join_room failed",error.code);
   return json({error:"Non è stato possibile entrare nella stanza."},500);
  }
  return json(data);
 }


 if(input.action==="begin_word_selection"){
  const roomId=String(input.roomId??"");
  const {data,error}=await admin.rpc("prepare_room_envelopes",{p_room_id:roomId,p_user_id:user.id});
  if(error){
   if(error.message.includes("NOT_HOST"))return json({error:"Solo chi ha creato la stanza può avviare la selezione."},403);
   if(error.message.includes("NOT_ENOUGH_PLAYERS"))return json({error:"Servono almeno due giocatori per iniziare."},409);
   if(error.message.includes("WORD_POOL_TOO_SMALL"))return json({error:"Il catalogo non contiene ancora abbastanza parole per tutti."},409);
   if(error.message.includes("ROOM_NOT_LOBBY"))return json({error:"La selezione delle parole è già stata avviata."},409);
   console.error("begin_word_selection failed",error.code);
   return json({error:"Non è stato possibile preparare le buste."},500);
  }
  return json(data);
 }
 if(input.action==="reserve_envelope"){
  const roomId=String(input.roomId??""),envelopeId=String(input.envelopeId??"");
  const {data,error}=await admin.rpc("reserve_room_envelope",{p_room_id:roomId,p_user_id:user.id,p_envelope_id:envelopeId});
  if(error){
   if(error.message.includes("NOT_YOUR_SELECTION_TURN"))return json({error:"Attendi il tuo turno: la scelta delle buste avviene in ordine di ingresso."},409);
   if(error.message.includes("ENVELOPE_ALREADY_TAKEN"))return json({error:"Questa busta è già stata scelta. Scegline un'altra."},409);
   if(error.message.includes("WORD_ALREADY_CHOSEN"))return json({error:"Hai già completato la tua scelta."},409);
   if(error.message.includes("NOT_ROOM_MEMBER"))return json({error:"Non fai parte di questa stanza."},403);
   if(error.message.includes("WORD_SELECTION_NOT_OPEN"))return json({error:"La selezione delle parole non è aperta."},409);
   console.error("reserve_envelope failed",error.code);
   return json({error:"Non è stato possibile riservare la busta."},500);
  }
  return json(data);
 }
 if(input.action==="choose_word"){
  const roomId=String(input.roomId??""),optionId=String(input.wordOptionId??"");
  const {data,error}=await admin.rpc("choose_room_envelope_word",{p_room_id:roomId,p_user_id:user.id,p_word_option_id:optionId});
  if(error){
   if(error.message.includes("NOT_YOUR_SELECTION_TURN"))return json({error:"Completa prima la scelta il giocatore che ti precede."},409);
   if(error.message.includes("ENVELOPE_NOT_RESERVED"))return json({error:"Devi prima scegliere una busta."},409);
   if(error.message.includes("WORD_NOT_IN_YOUR_ENVELOPE"))return json({error:"Puoi scegliere solo una delle quattro parole della tua busta."},409);
   if(error.message.includes("WORD_SELECTION_NOT_OPEN"))return json({error:"La selezione delle parole non è aperta."},409);
   if(error.message.includes("NOT_ROOM_MEMBER"))return json({error:"Non fai parte di questa stanza."},403);
   console.error("choose_word failed",error.code);
   return json({error:"Non è stato possibile salvare la parola."},500);
  }
  return json(data);
 }
 if(input.action==="start_game"){
  const roomId=String(input.roomId??"");
  const {data,error}=await admin.rpc("start_room_game",{p_room_id:roomId,p_user_id:user.id});
  if(error){
   if(error.message.includes("NOT_HOST"))return json({error:"Solo chi ha creato la stanza può avviare la partita."},403);
   if(error.message.includes("ROOM_NOT_FOUND"))return json({error:"Stanza non trovata."},404);
   if(error.message.includes("NOT_ENOUGH_PLAYERS"))return json({error:"Servono almeno due giocatori per iniziare."},409);
   if(error.message.includes("WORDS_NOT_ALL_SELECTED"))return json({error:"Non tutti i giocatori hanno scelto una parola."},409);
   if(error.message.includes("WORD_SELECTION_NOT_OPEN"))return json({error:"La selezione delle parole non è aperta."},409);
   console.error("start_room_game failed",error.code);
   return json({error:"Non è stato possibile avviare la partita."},500);
  }
  return json(data);
 }
 if(input.action==="leave_room"){
  const roomId=String(input.roomId??"");
  if(!/^[0-9a-f-]{36}$/i.test(roomId))return json({error:"Stanza non valida."},400);
  const {data,error}=await admin.rpc("leave_room",{p_room_id:roomId,p_user_id:user.id});
  if(error){
   if(error.message.includes("NOT_ACTIVE_MEMBER"))return json({error:"Non fai più parte di questa partita."},403);
   if(error.message.includes("ROOM_NOT_FOUND"))return json({error:"Stanza non trovata."},404);
   console.error("leave_room failed",error.code,error.message);
   return json({error:"Non è stato possibile uscire dalla partita. Riprova."},500);
  }
  return json(data??{ok:true});
 }

 if(input.action==="request_rematch"){
  const roomId=String(input.roomId??"");
  if(!/^[0-9a-f-]{36}$/i.test(roomId))return json({error:"Stanza non valida."},400);
  const {data:sourceRoom,error:sourceError}=await admin.from("rooms").select("id,status,host_user_id").eq("id",roomId).maybeSingle();
  if(sourceError||!sourceRoom)return json({error:"Stanza non trovata."},404);
  if(sourceRoom.status!=="finished")return json({error:"Puoi richiedere una nuova partita solo al termine della partita."},409);
  if(sourceRoom.host_user_id!==user.id)return json({error:"Solo chi ha creato la stanza può richiedere una nuova partita."},403);
  const {data:hostMembership}=await admin.from("room_players").select("id").eq("room_id",roomId).eq("user_id",user.id).eq("is_active",true).maybeSingle();
  if(!hostMembership)return json({error:"Non fai più parte di questa stanza."},403);
  const {data:players,error:playersError}=await admin.from("room_players").select("id,user_id,display_name").eq("room_id",roomId).eq("is_active",true).neq("user_id",user.id);
  if(playersError)return json({error:"Non è stato possibile recuperare i giocatori."},500);
  if(!players?.length)return json({error:"Non ci sono altri giocatori da invitare."},409);
  const {data:request,error:requestError}=await admin.from("rematch_requests").insert({source_room_id:roomId,host_user_id:user.id}).select("id").single();
  if(requestError){
   if(requestError.code==="23505")return json({error:"Hai già una richiesta di nuova partita in corso."},409);
   console.error("request_rematch failed",requestError.code);
   return json({error:"Non è stato possibile inviare la richiesta."},500);
  }
  const {error:inviteError}=await admin.from("rematch_responses").insert(players.map((p:any)=>({request_id:request.id,source_player_id:p.id,user_id:p.user_id,display_name:p.display_name})));
  if(inviteError){
   await admin.from("rematch_requests").delete().eq("id",request.id);
   console.error("rematch invite creation failed",inviteError.code);
   return json({error:"Non è stato possibile preparare gli inviti."},500);
  }
  return json({requestId:request.id,invitedCount:players.length});
 }

 if(input.action==="respond_rematch"){
  const requestId=String(input.requestId??"");
  const accept=input.accept===true;
  if(!/^[0-9a-f-]{36}$/i.test(requestId))return json({error:"Richiesta non valida."},400);
  const {data,error}=await admin.rpc("respond_to_rematch",{p_request_id:requestId,p_user_id:user.id,p_accept:accept});
  if(error){
   if(error.message.includes("REMATCH_NOT_FOUND"))return json({error:"Questa richiesta non è più disponibile."},404);
   if(error.message.includes("NOT_INVITED_TO_REMATCH"))return json({error:"Non sei tra i giocatori invitati."},403);
   if(error.message.includes("REMATCH_CLOSED"))return json({error:"La richiesta è già stata chiusa."},409);
   if(error.message.includes("REMATCH_ROOM_NOT_AVAILABLE"))return json({error:"La nuova lobby non è più disponibile."},409);
   console.error("respond_rematch failed",error.code,error.message);
   return json({error:"Non è stato possibile registrare la risposta."},500);
  }
  return json(data);
 }

 if(input.action==="get_game_state"){
  const roomId=String(input.roomId??"");
  let {data:room,error:roomError}=await admin.from("rooms").select("id,code,status,timer_seconds,current_round,current_turn,selection_round,turn_deadline,host_user_id").eq("id",roomId).single();
  if(roomError||!room)return json({error:"Stanza non trovata."},404);
  if(room.status==="playing"){
   const {data:dueTurn}=await admin.from("game_turns").select("id,status,deadline_at").eq("room_id",roomId).eq("round_no",room.current_round).eq("turn_no",room.current_turn).maybeSingle();
   if(dueTurn?.status==="guessing"&&dueTurn.deadline_at&&new Date(dueTurn.deadline_at).getTime()<=Date.now()){
    const {error:expireError}=await admin.rpc("expire_guess_round",{p_turn_id:dueTurn.id});
    if(expireError)console.error("expire guess round failed",expireError.code);
    const refreshed=await admin.from("rooms").select("id,code,status,timer_seconds,current_round,current_turn,selection_round,turn_deadline,host_user_id").eq("id",roomId).single();
    if(refreshed.data)room=refreshed.data;
   }
  }
  const {data:players}=await admin.from("room_players").select("id,display_name,seat_no,score").eq("room_id",roomId).eq("is_active",true).order("seat_no");
  const {data:membership}=await admin.from("room_players").select("id").eq("room_id",roomId).eq("user_id",user.id).eq("is_active",true).maybeSingle();
  if(!membership)return json({error:"Non fai parte di questa stanza."},403);

  let rematchInvite:any=null,rematchRoom:any=null,rematchRequestPending=false;
  const {data:latestRematch}=await admin.from("rematch_requests").select("id,status,new_room_id,host_user_id,created_at").eq("source_room_id",roomId).order("created_at",{ascending:false}).limit(1).maybeSingle();
  if(latestRematch){
   if(latestRematch.host_user_id===user.id){
    rematchRequestPending=latestRematch.status==="pending";
    if(latestRematch.new_room_id){
     const {count:acceptedCount}=await admin.from("rematch_responses").select("id",{count:"exact",head:true}).eq("request_id",latestRematch.id).eq("response","accepted");
     if((acceptedCount??0)>0){
      const {data:newRoom}=await admin.from("rooms").select("id,code,status,timer_seconds,current_round,current_turn,turn_deadline,host_user_id").eq("id",latestRematch.new_room_id).maybeSingle();
      if(newRoom)rematchRoom=newRoom;
     }
    }
   } else if(latestRematch.status==="pending"){
    const {data:myInvite}=await admin.from("rematch_responses").select("id,response").eq("request_id",latestRematch.id).eq("user_id",user.id).maybeSingle();
    if(myInvite&&myInvite.response===null)rematchInvite={requestId:latestRematch.id};
   }
  }

  const {data:ownChoice}=await admin.from("secret_word_choices").select("id,envelope_code,word_option_id").eq("room_id",roomId).eq("player_id",membership.id).eq("round_no",room.selection_round??1).maybeSingle();
  const {count:selectedCount}=await admin.from("secret_word_choices").select("id,room_players!inner(id)",{count:"exact",head:true}).eq("room_id",roomId).eq("round_no",room.current_round===2?2:1).eq("room_players.is_active",true);
  let envelopes:any[]=[],ownEnvelope:any=null,canReserveEnvelope=false,selectionPlayerName:string|null=null,selectedPlayerIds:string[]=[];
  if(room.status==="word_selection"){
   const {data:envelopeRows}=await admin.from("room_envelopes").select("id,envelope_no,assigned_player_id").eq("room_id",roomId).eq("round_no",room.current_round===2?2:1).order("envelope_no");
   envelopes=(envelopeRows??[]).map((e:any)=>({id:e.id,code:String(e.envelope_no),available:!e.assigned_player_id}));
   const {data:selectionChoices}=await admin.from("secret_word_choices").select("player_id").eq("room_id",roomId).eq("round_no",room.current_round===2?2:1);
   selectedPlayerIds=(selectionChoices??[]).map((c:any)=>c.player_id);
   const completedSelection=new Set(selectedPlayerIds);
   const {data:selectionOrder}=await admin.from("room_players").select("id,display_name").eq("room_id",roomId).eq("is_active",true).order("seat_no");
   const nextSelector=(selectionOrder??[]).find((p:any)=>!completedSelection.has(p.id));
   selectionPlayerName=nextSelector?.display_name??null;
   const mine=(envelopeRows??[]).find((e:any)=>e.assigned_player_id===membership.id);
   if(mine){
    const {data:words}=await admin.from("room_envelope_words").select("word_option_id,word_options(id,word)").eq("envelope_id",mine.id);
    ownEnvelope={id:mine.id,code:String(mine.envelope_no),words:(words??[]).map((x:any)=>({id:x.word_options.id,word:x.word_options.word}))};
   } else if(!ownChoice){
    const pendingHasEnvelope=(envelopeRows??[]).some((e:any)=>e.assigned_player_id===nextSelector?.id);
    canReserveEnvelope=nextSelector?.id===membership.id&&!pendingHasEnvelope;
   }
  }
  let turn:any=null,clues:any[]=[],secretWord:string|null=null,revealed:any=null;
  if(room.status==="playing"){
   const {data:activeTurn}=await admin.from("game_turns").select("id,round_no,turn_no,proposer_player_id,status,failed_attempts,guess_round,deadline_at,secret_choice_id").eq("room_id",roomId).eq("round_no",room.current_round).eq("turn_no",room.current_turn).maybeSingle();
   turn=activeTurn;
   if(turn){
    const {data:clueRows}=await admin.from("turn_clues").select("id,clue_text,affinity_percent,guessability_percent,guess_round,created_at").eq("turn_id",turn.id).order("created_at");
    clues=clueRows??[];
    const {count:myAnswerCount}=await admin.from("private_answers").select("id",{count:"exact",head:true}).eq("turn_id",turn.id).eq("guess_round",turn.guess_round).eq("player_id",membership.id);
    turn.myAnswerSubmitted=(myAnswerCount??0)>0;
    if(turn.proposer_player_id===membership.id){
     const {data:secret}=await admin.from("secret_word_choices").select("word_options(word)").eq("id",turn.secret_choice_id).single();
     secretWord=(secret as any)?.word_options?.word??null;
    }
   }
  }

  let previousAnswers:any=null;
  if(turn?.status==="clue"&&turn.guess_round>1){
   const {data:answerRows}=await admin.from("private_answers").select("answer_text,is_correct,player_id").eq("turn_id",turn.id).eq("guess_round",turn.guess_round-1).not("revealed_at","is",null).order("submitted_at");
   if(answerRows?.length){
    const ids=[...new Set(answerRows.map((a:any)=>a.player_id))];
    const {data:answerPlayers}=ids.length?await admin.from("room_players").select("id,display_name").in("id",ids):{data:[]};
    const names=new Map((answerPlayers??[]).map((p:any)=>[p.id,p.display_name]));
    previousAnswers={guessRound:turn.guess_round-1,answers:answerRows.map((a:any)=>({answer:a.answer_text,correct:a.is_correct,playerName:names.get(a.player_id)??"Giocatore"}))};
   }
  }
  const {data:previous}=await admin.from("game_turns").select("id,round_no,turn_no,proposer_player_id,secret_choice_id,status,guess_round").eq("room_id",roomId).in("status",["revealed","expired"]).order("round_no",{ascending:false}).order("turn_no",{ascending:false}).limit(1).maybeSingle();
  if(previous){
   const {data:secret}=await admin.from("secret_word_choices").select("word_options(word)").eq("id",previous.secret_choice_id).single();
   const {data:revealedAnswers}=await admin.from("private_answers").select("answer_text,is_correct,player_id,guess_round").eq("turn_id",previous.id).not("revealed_at","is",null).order("submitted_at");
   const answerRows=revealedAnswers??[];
   const ids=[...new Set(answerRows.map((a:any)=>a.player_id))];
   const {data:answerPlayers}=ids.length?await admin.from("room_players").select("id,display_name").in("id",ids):{data:[]};
   const playerNames=new Map((answerPlayers??[]).map((p:any)=>[p.id,p.display_name]));
   revealed={round:previous.round_no,turn:previous.turn_no,word:(secret as any)?.word_options?.word??null,timedOut:previous.status==="expired",answers:answerRows.map((a:any)=>({answer:a.answer_text,correct:a.is_correct,playerName:playerNames.get(a.player_id)??"Giocatore"}))};
  }
  return json({serverNow:new Date().toISOString(),room:{id:room.id,code:room.code,status:room.status,timer_seconds:room.timer_seconds,current_round:room.current_round,current_turn:room.current_turn,turn_deadline:room.turn_deadline,host_user_id:room.host_user_id},players:players??[],isHost:room.host_user_id===user.id,ownPlayerId:membership.id,rematchInvite,rematchRoom,rematchRequestPending,ownChoice:ownChoice?{envelope_code:ownChoice.envelope_code,word_option_id:ownChoice.word_option_id}:null,ownEnvelope,canReserveEnvelope,selectionPlayerName,selectedPlayerIds,selectedCount:selectedCount??0,envelopes,turn,clues,secretWord,revealed,previousAnswers});
 }


 if(input.action==="submit_clue"){
  const turnId=String(input.turnId??"");
  const clueText=String(input.clueText??"").trim();
  if(!turnId||clueText.length<1||clueText.length>280)return json({error:"L'indizio deve contenere da 1 a 280 caratteri."},400);
  const {data:turn,error:turnError}=await admin.from("game_turns").select("id,room_id,proposer_player_id,status,deadline_at,secret_choice_id").eq("id",turnId).maybeSingle();
  if(turnError||!turn)return json({error:"Turno non trovato."},404);
  const lookupStartedAt=Date.now();
  const [memberResult,choiceResult]=await Promise.all([
   admin.from("room_players").select("id").eq("room_id",turn.room_id).eq("user_id",user.id).eq("is_active",true).maybeSingle(),
   admin.from("secret_word_choices").select("word_options!secret_word_choices_word_option_id_fkey(word)").eq("id",turn.secret_choice_id).single()
  ]);
  const member=memberResult.data;
  if(!member)return json({error:"Non fai parte di questa stanza."},403);
  if(turn.proposer_player_id!==member.id)return json({error:"Solo il proponente può inserire un indizio."},403);
  if(turn.status!=="clue"||(turn.deadline_at&&new Date(turn.deadline_at).getTime()<=Date.now()))return json({error:"La fase degli indizi è chiusa."},409);
  const apiKey=Deno.env.get("GEMINI_API_KEY");
  if(!apiKey)return json({error:"Il calcolo semantico non è ancora configurato. Serve collegare la chiave del servizio AI nelle impostazioni sicure di Supabase."},503);
  const wordRow=(choiceResult.data as any)?.word_options;
  if(choiceResult.error||!wordRow?.word)return json({error:"Parola segreta non disponibile."},500);
  const {data:previousClues,error:previousCluesError}=await admin.from("turn_clues").select("clue_text").eq("turn_id",turnId).order("created_at",{ascending:true});
  if(previousCluesError)return json({error:"Non è stato possibile recuperare gli indizi precedenti."},500);
  const clueHistory=(previousClues??[]).map((row:any)=>String(row.clue_text));
  console.log("submit_clue lookup_ms",Date.now()-lookupStartedAt);
  let affinity:number,guessability:number;
  const semanticStartedAt=Date.now();
  try{
   const requestBody={systemInstruction:{parts:[{text:"Sei il valutatore semantico del gioco Parola Nascosta. Valuta in italiano due metriche distinte, entrambe interi da 0 a 100.\n\nPRINCIPIO FONDAMENTALE\nL'affinità misura esclusivamente il rapporto tra la PAROLA SEGRETA e il SOLO NUOVO INDIZIO, considerati isolatamente. Non considerare gli indizi precedenti, non sommare associazioni e non aumentare affinity perché la sequenza complessiva rende la soluzione più facile. Gli indizi precedenti servono esclusivamente per guessability.\n\n1) affinity: forza del collegamento tra parola segreta e nuovo indizio, valutato da solo.\n2) guessability: quanto l'intera sequenza degli indizi, precedenti più nuovo, permette a una persona mediamente informata di dedurre la parola. Valuta complementarità e ridondanza, senza sommare meccanicamente.\n\nMETODO DI VALUTAZIONE DELL'AFFINITÀ\nPrima di assegnare il punteggio, esplora più interpretazioni ragionevoli delle due parole. Non fermarti al primo significato letterale:\n- verifica se, unite o associate in entrambe le direzioni, formano un'espressione composta, una locuzione, un modo di dire, un termine tecnico o una denominazione riconosciuta;\n- considera riferimenti a canzoni e artisti, film e personaggi, opere, mitologia, storia, simboli, sport, cultura popolare, tradizioni, gastronomia e usanze locali;\n- considera relazioni funzionali precise: strumento e uso, oggetto e componente, oggetto e contesto tipico, alimento e piatto, parte del corpo e denominazione medica;\n- considera associazioni territoriali o dialettali quando sono autentiche e riconoscibili nel contesto culturale pertinente, anche se non sono note a chiunque;\n- valuta il significato dell'espressione o del riferimento completo, non soltanto la somiglianza tra i significati isolati delle parole.\n\nLe associazioni indirette possono essere fortissime quando il passaggio è breve, stabile e culturalmente condiviso. Non penalizzare automaticamente un collegamento perché richiede un passaggio intermedio: per esempio, MARTELLO → GIUSTIZIA richiama il martelletto del giudice; TUTA → MAHMOOD richiama il brano «Tuta Gold» di Mahmood; LINGUA → PEARÀ richiama la tradizione veronese del bollito accompagnato dalla pearà, anche con la lingua tra le carni servite.\n\nNon inventare collegamenti arbitrari per giustificare un punteggio alto. Distingui una locuzione realmente esistente da una combinazione che si potrebbe costruire soltanto con fantasia. Considera quanto il riferimento sia stabile, specifico e riconoscibile per una persona mediamente informata nel contesto italiano; per riferimenti locali autentici, non azzerare il valore solo perché sono territorialmente circoscritti.\n\nSCALA DI AFFINITÀ\n- 0-19: collegamento assente o praticamente inesistente.\n- 20-39: collegamento molto remoto, generico o basato su un'associazione personale.\n- 40-59: collegamento debole ma spiegabile.\n- 60-74: collegamento plausibile, non immediato.\n- 75-87: collegamento chiaro e riconoscibile.\n- 88-94: collegamento forte, comune o caratteristico.\n- 95-99: collegamento eccezionalmente forte, preciso e condiviso, anche se passa attraverso un'espressione, un riferimento culturale o una relazione funzionale consolidata.\n- 100: esclusivamente quando l'indizio coincide direttamente con la parola segreta (stessa parola, ammesse solo differenze puramente grafiche come maiuscole/minuscole o accenti). Sinonimi, espressioni composte e associazioni, anche fortissime, non ricevono 100.\n\nRIFERIMENTI DI CALIBRAZIONE\nUsa questi esempi come ancore per capire la forza dei collegamenti, non come valori da copiare indiscriminatamente. Mantieni coerenza con esempi di forza comparabile:\n- ALBERO → MAESTRO: 94 (espressione «albero maestro»).\n- LINGUA → MADRE: 93 (espressione «lingua madre»).\n- LINGUA → DENTI: 88 (relazione fisica e funzionale chiara).\n- LINGUA → PEARÀ: almeno 95 (associazione gastronomica veronese: lingua servita tradizionalmente con il bollito accompagnato dalla pearà).\n- GAMBA → TAVOLO: 97 (espressione comune «gamba del tavolo»).\n- CAROTA → PUPAZZO DI NEVE: 95 (associazione convenzionale e immediatamente riconoscibile).\n- TUTA → MAHMOOD: almeno 95 (riferimento al brano «Tuta Gold» di Mahmood).\n- ZEBRA → STRISCIA: 98 (caratteristica distintiva).\n- ZEBRA → BIANCO E NERO: 98 (caratteristica distintiva).\n- ZEBRA → JUVENTUS: 85 (associazione culturale attraverso le strisce bianconere e il soprannome «zebre»).\n- MARTELLO → FALCE: 96 (simbolo consolidato «falce e martello»).\n- MARTELLO → PNEUMATICO: 97 (termine composto «martello pneumatico»).\n- MARTELLO → PIEDE: 90 (denominazione medica «piede a martello»).\n- MARTELLO → GIUDICE: circa 89 (martelletto del giudice).\n- MARTELLO → GIUSTIZIA: circa 89 (riferimento simbolico al martelletto del giudice e alla funzione giudiziaria).\n- MARTELLO → THOR: 97 (Mjöllnir, il martello di Thor).\n- MARTELLO → CHIODI: 98 (relazione funzionale diretta e quotidiana).\n- MARTELLO → INCUDINE: 96 (coppia tradizionale nella lavorazione dei metalli).\n- MARTELLO → BATTERE: 89 (azione tipica, ma verbo con significati molteplici).\n- MARTELLO → OFFICINA: 85 (ambiente d'uso tipico, non esclusivo).\n- MARTELLO → COSTRUZIONE: 85 (ambito d'uso tipico, non esclusivo).\n- MARTELLO → MUSCOLO: 65 (collegamento plausibile attraverso la forza necessaria a usarlo).\n- CANE → GATTO: 96 (coppia idiomatica «come cane e gatto»).\n- CANE → OSSO: 97; CANE → CUCCIA: 98; CANE → GUINZAGLIO: 97; CANE → COLLARE: 96; CANE → GUARDIA: 96 («cane da guardia»).\n- CALDO → FREDDO: 96.\n- MARE → OMBRELLONE: 94; PIOGGIA → OMBRELLO: 95.\n- LIBRO → BIBLIOTECA: 88; AEREO → PILOTA: 88.\n- TORTA → CIOCCOLATO: 90; TORTA → COMPLEANNO: 97; TORTA → CANDELINE: 99; TORTA → FETTA: 96; TORTA → MELE: 88; TORTA → NONNA: 68.\n\nNon appiattire tutte le associazioni plausibili su 90-99: riserva i valori più alti ai legami davvero specifici, immediati e condivisi. Al tempo stesso, non sottovalutare espressioni composte, riferimenti culturali e territoriali autentici o associazioni che richiedono un solo passaggio mentale naturale. Una relazione generica di categoria o di ambiente non deve ricevere lo stesso punteggio di un'espressione precisa e riconoscibile.\n\nGUESSABILITY\nCalcola guessability separatamente, usando l'insieme degli indizi precedenti e del nuovo indizio. Non lasciare che guessability influenzi affinity. Gli indizi precedenti non devono mai alterare il punteggio di affinità del nuovo indizio.\n\nRestituisci esclusivamente JSON valido con entrambe le proprietà: {\"affinity\": intero, \"guessability\": intero}."}]},contents:[{role:"user",parts:[{text:"Parola segreta: "+wordRow.word+"\nIndizi precedenti: "+(clueHistory.length?clueHistory.map((x:string,i:number)=>(i+1)+". "+x).join("\n"):"nessuno")+"\nNuovo indizio: "+clueText+"\nValuta affinity sul nuovo indizio soltanto e guessability sull'intera sequenza."}]}],generationConfig:{maxOutputTokens:96,thinkingConfig:{thinkingLevel:"MINIMAL"},responseMimeType:"application/json",responseSchema:{type:"OBJECT",properties:{affinity:{type:"INTEGER"},guessability:{type:"INTEGER"}},required:["affinity","guessability"]}}};
   let aiResponse:Response|null=null;
   const retryDelays=[700,1500];
   for(let attempt=0;attempt<3;attempt++){
    try{
     aiResponse=await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",{method:"POST",headers:{"x-goog-api-key":apiKey,"Content-Type":"application/json"},body:JSON.stringify(requestBody),signal:AbortSignal.timeout(20000)});
    }catch(fetchError){
     console.error("semantic provider network error",JSON.stringify({attempt:attempt+1,error:String(fetchError)}));
     throw fetchError;
    }
    if(aiResponse.ok)break;
    const retryable=aiResponse.status===429||aiResponse.status===503;
    if(!retryable||attempt===2)break;
    const delay=retryDelays[attempt];
    console.warn("semantic provider retry",JSON.stringify({status:aiResponse.status,nextAttempt:attempt+2,delayMs:delay}));
    await new Promise(resolve=>setTimeout(resolve,delay));
   }
   if(!aiResponse?.ok){
    const providerStatus=aiResponse?.status??502;
    console.error("semantic provider unavailable",JSON.stringify({status:providerStatus,attempts:3}));
    const code=providerStatus===429?"GEMINI_RATE_LIMITED":"GEMINI_TEMPORARILY_UNAVAILABLE";
    return json({error:"Il servizio di valutazione è momentaneamente sovraccarico o non disponibile. Il tuo indizio non è stato inviato: riprova tra qualche secondo.",code},providerStatus===429?429:503);
   }
   const aiData=await aiResponse.json();
   const candidate=aiData.candidates?.[0];
   const rawText=candidate?.content?.parts?.map((part:any)=>part.text??"").join("").trim()??"";
   let parsed:any=null;
   try{parsed=JSON.parse(rawText)}catch{
    const affinityMatch=rawText.match(/"affinity"\s*:\s*(\d{1,3})/);
    const guessabilityMatch=rawText.match(/"guessability"\s*:\s*(\d{1,3})/);
    if(affinityMatch&&guessabilityMatch)parsed={affinity:Number(affinityMatch[1]),guessability:Number(guessabilityMatch[1])};
   }
   affinity=Number(parsed?.affinity);
   guessability=Number(parsed?.guessability);
   if(!Number.isFinite(affinity)||!Number.isFinite(guessability)){console.error("semantic response invalid",JSON.stringify({finishReason:candidate?.finishReason,hasText:Boolean(rawText),textLength:rawText.length}));throw new Error("Invalid semantic scores")}
   affinity=Math.max(0,Math.min(100,Math.round(affinity)));
   guessability=Math.max(0,Math.min(100,Math.round(guessability)));
   console.log("submit_clue semantic_ms",Date.now()-semanticStartedAt);
  }catch(error){console.error("semantic evaluation failed",String(error));return json({error:"Non è stato possibile completare la valutazione semantica. Riprova."},502)}
  const recordStartedAt=Date.now();
  const {data:recorded,error:recordError}=await admin.rpc("record_turn_clue",{p_turn_id:turnId,p_user_id:user.id,p_clue_text:clueText,p_affinity:affinity,p_guessability:guessability});
  if(recordError){
   if(recordError.message.includes("CLUE_ALREADY_USED"))return json({error:"Hai già utilizzato questo indizio in questo turno. Prova con un'associazione diversa."},409);
   if(recordError.message.includes("NOT_PROPOSER"))return json({error:"Solo il proponente può inserire un indizio."},403);
   if(recordError.message.includes("TURN_NOT_ACTIVE")||recordError.message.includes("TURN_EXPIRED"))return json({error:"Il turno non è più attivo."},409);
   console.error("record_turn_clue failed",recordError.code);
   return json({error:"Non è stato possibile salvare l'indizio."},500);
  }
  console.log("submit_clue record_ms",Date.now()-recordStartedAt);
  return json({affinity,unlocked:Boolean(recorded?.unlocked),guessRound:recorded?.guessRound??recorded?.guess_round??null});
 }


 if(input.action==="submit_answer"){
  const turnId=String(input.turnId??"");
  const answerText=String(input.answerText??"").trim();
  if(!turnId||answerText.length<1||answerText.length>120)return json({error:"La risposta deve contenere da 1 a 120 caratteri."},400);
  const {data:result,error:answerError}=await admin.rpc("submit_private_answer",{p_turn_id:turnId,p_user_id:user.id,p_answer_text:answerText});
  if(answerError){
   const message=answerError.message??"";
   if(message.includes("ANSWER_INVALID"))return json({error:"La risposta deve contenere da 1 a 120 caratteri."},400);
   if(message.includes("TURN_NOT_FOUND"))return json({error:"Turno non trovato."},404);
   if(message.includes("GUESSING_NOT_OPEN"))return json({error:"Non è ancora possibile inviare una risposta."},409);
   if(message.includes("TURN_EXPIRED"))return json({error:"Il tempo per rispondere è terminato."},409);
   if(message.includes("NOT_ROOM_MEMBER"))return json({error:"Non fai parte di questa stanza."},403);
   if(message.includes("PROPOSER_CANNOT_GUESS"))return json({error:"Il proponente non può indovinare la parola."},403);
   if(message.includes("ANSWER_ALREADY_SUBMITTED"))return json({error:"Hai già inviato una risposta per questo turno."},409);
   console.error("submit_private_answer failed",answerError.code,message);
   return json({error:"Non è stato possibile inviare la risposta."},500);
  }
  return json(result??{submitted:true});
 }

 return json({error:"Azione non ancora implementata",action:input.action??null},501);
});