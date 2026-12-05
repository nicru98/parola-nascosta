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
  const displayName=String(input.displayName??"").trim().slice(0,24),timerSeconds=Number(input.timerSeconds??180);
  if(!displayName)return json({error:"Nome giocatore obbligatorio"},400);
  if(![60,120,180,240,300].includes(timerSeconds))return json({error:"Timer non valido"},400);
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
   console.error("join_room failed",error.code);
   return json({error:"Non è stato possibile entrare nella stanza."},500);
  }
  return json(data);
 }

 if(input.action==="begin_word_selection"){
  const roomId=String(input.roomId??"");
  const {data:room,error}=await admin.from("rooms").select("id,host_user_id,status").eq("id",roomId).single();
  if(error||!room)return json({error:"Stanza non trovata."},404);
  if(room.host_user_id!==user.id)return json({error:"Solo chi ha creato la stanza può avviare la selezione."},403);
  if(room.status!=="lobby")return json({error:"La selezione delle parole è già stata avviata."},409);
  const {error:updateError}=await admin.from("rooms").update({status:"word_selection"}).eq("id",roomId);
  if(updateError)return json({error:"Non è stato possibile avviare la selezione."},500);
  await admin.from("room_events").insert({room_id:roomId,event_type:"word_selection_started",payload:{}});
  return json({ok:true,status:"word_selection"});
 }
 if(input.action==="list_word_options"){
  const roomId=String(input.roomId??"");
  const {data:membership}=await admin.from("room_players").select("id").eq("room_id",roomId).eq("user_id",user.id).maybeSingle();
  if(!membership)return json({error:"Non fai parte di questa stanza."},403);
  const {data:options,error}=await admin.from("word_options").select("id,envelope_code,word").eq("active",true).order("envelope_code").order("word");
  if(error)return json({error:"Catalogo parole non disponibile."},500);
  const envelopes=Object.values((options??[]).reduce((acc:Record<string,{code:string;words:{id:string;word:string}[]}>,option:any)=>{
   acc[option.envelope_code]??={code:option.envelope_code,words:[]};
   acc[option.envelope_code].words.push({id:option.id,word:option.word});
   return acc;
  },{}));
  return json({envelopes});
 }
 if(input.action==="choose_word"){
  const roomId=String(input.roomId??""),optionId=String(input.wordOptionId??"");
  const {data:room,error:roomError}=await admin.from("rooms").select("id,status").eq("id",roomId).single();
  if(roomError||!room)return json({error:"Stanza non trovata."},404);
  if(room.status!=="word_selection")return json({error:"La selezione delle parole non è aperta."},409);
  const {data:player}=await admin.from("room_players").select("id").eq("room_id",roomId).eq("user_id",user.id).maybeSingle();
  if(!player)return json({error:"Non fai parte di questa stanza."},403);
  const {data:option}=await admin.from("word_options").select("id,envelope_code,normalized_word").eq("id",optionId).eq("active",true).maybeSingle();
  if(!option)return json({error:"Parola non disponibile."},404);
  const {error:insertError}=await admin.from("secret_word_choices").insert({
   room_id:roomId,player_id:player.id,envelope_code:option.envelope_code,word_option_id:option.id,normalized_word:option.normalized_word
  });
  if(insertError){
   if(insertError.code==="23505")return json({error:"Hai già scelto una parola oppure questa parola è già stata scelta da un altro giocatore."},409);
   console.error("choose_word failed",insertError.code);
   return json({error:"Non è stato possibile salvare la scelta."},500);
  }
  await admin.from("room_events").insert({room_id:roomId,event_type:"player_word_selected",payload:{playerId:player.id}});
  return json({ok:true});
 }
 if(input.action==="start_game"){
  const roomId=String(input.roomId??"");
  const {data:room,error:roomError}=await admin.from("rooms").select("id,host_user_id,status,timer_seconds").eq("id",roomId).single();
  if(roomError||!room)return json({error:"Stanza non trovata."},404);
  if(room.host_user_id!==user.id)return json({error:"Solo chi ha creato la stanza può avviare la partita."},403);
  if(room.status!=="word_selection")return json({error:"La stanza non è nella fase di selezione parole."},409);
  const {data:players,error:playersError}=await admin.from("room_players").select("id,seat_no").eq("room_id",roomId).order("seat_no");
  if(playersError||!players||players.length<2)return json({error:"Servono almeno due giocatori per iniziare."},409);
  const {data:choices,error:choicesError}=await admin.from("secret_word_choices").select("id,player_id").eq("room_id",roomId);
  if(choicesError)return json({error:"Non è stato possibile verificare le scelte."},500);
  const selected=new Set((choices??[]).map((choice:any)=>choice.player_id));
  if(players.some((player:any)=>!selected.has(player.id)))return json({error:"Non tutti i giocatori hanno scelto una parola."},409);
  const choiceByPlayer=new Map((choices??[]).map((choice:any)=>[choice.player_id,choice.id]));
  const turnRows=[];
  for(let round=1;round<=2;round++){
   for(let index=0;index<players.length;index++){
    const player=players[index];
    turnRows.push({room_id:roomId,round_no:round,turn_no:index+1,proposer_player_id:player.id,secret_choice_id:choiceByPlayer.get(player.id),status:"clue"});
   }
  }
  const {error:turnError}=await admin.from("game_turns").insert(turnRows);
  if(turnError){console.error("start_game turns failed",turnError.code);return json({error:"Non è stato possibile preparare i turni."},500);}
  const deadline=new Date(Date.now()+room.timer_seconds*1000).toISOString();
  const {error:updateError}=await admin.from("rooms").update({status:"playing",current_round:1,current_turn:1,turn_deadline:deadline}).eq("id",roomId);
  if(updateError)return json({error:"Non è stato possibile avviare la partita."},500);
  await admin.from("game_turns").update({deadline_at:deadline}).eq("room_id",roomId).eq("round_no",1).eq("turn_no",1);
  await admin.from("room_events").insert({room_id:roomId,event_type:"game_started",payload:{round:1,turn:1}});
  return json({ok:true,status:"playing",round:1,turn:1,deadline});
 }
 if(input.action==="get_game_state"){
  const roomId=String(input.roomId??"");
  const {data:room,error:roomError}=await admin.from("rooms").select("id,code,status,timer_seconds,current_round,current_turn,turn_deadline,host_user_id").eq("id",roomId).single();
  if(roomError||!room)return json({error:"Stanza non trovata."},404);
  const {data:players}=await admin.from("room_players").select("id,display_name,seat_no,score").eq("room_id",roomId).order("seat_no");
  const {data:membership}=await admin.from("room_players").select("id").eq("room_id",roomId).eq("user_id",user.id).maybeSingle();
  if(!membership)return json({error:"Non fai parte di questa stanza."},403);
  const {data:ownChoice}=await admin.from("secret_word_choices").select("id,envelope_code,word_option_id").eq("room_id",roomId).eq("player_id",membership.id).maybeSingle();
  const {count:selectedCount}=await admin.from("secret_word_choices").select("id",{count:"exact",head:true}).eq("room_id",roomId);
  let envelopes:any[]=[];
  if(room.status==="word_selection"){
   const {data:options}=await admin.from("word_options").select("id,envelope_code,word").eq("active",true).order("envelope_code").order("word");
   const {data:used}=await admin.from("secret_word_choices").select("normalized_word").eq("room_id",roomId);
   const usedWords=new Set((used??[]).map((x:any)=>x.normalized_word));
   envelopes=Object.values((options??[]).reduce((acc:Record<string,{code:string;words:{id:string;word:string}[]}>,option:any)=>{
    if(!usedWords.has(option.word.toLocaleLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").replace(/[^a-z0-9]/g,""))){
     acc[option.envelope_code]??={code:option.envelope_code,words:[]};
     acc[option.envelope_code].words.push({id:option.id,word:option.word});
    }
    return acc;
   },{}));
  }
  let turn:any=null,clues:any[]=[],secretWord:string|null=null,revealed:any=null;
  if(room.status==="playing"){
   const {data:activeTurn}=await admin.from("game_turns").select("id,round_no,turn_no,proposer_player_id,status,failed_attempts,guess_round,deadline_at,secret_choice_id").eq("room_id",roomId).eq("round_no",room.current_round).eq("turn_no",room.current_turn).maybeSingle();
   turn=activeTurn;
   if(turn){
    const {data:clueRows}=await admin.from("turn_clues").select("id,clue_text,affinity_percent,guess_round,created_at").eq("turn_id",turn.id).eq("guess_round",turn.guess_round).order("created_at");
    clues=clueRows??[];
    const {count:myAnswerCount}=await admin.from("private_answers").select("id",{count:"exact",head:true}).eq("turn_id",turn.id).eq("guess_round",turn.guess_round).eq("player_id",membership.id);
    turn.myAnswerSubmitted=(myAnswerCount??0)>0;
    if(turn.proposer_player_id===membership.id){
     const {data:secret}=await admin.from("secret_word_choices").select("word_options(word)").eq("id",turn.secret_choice_id).single();
     secretWord=(secret as any)?.word_options?.word??null;
    }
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
   revealed={round:previous.round_no,turn:previous.turn_no,word:(secret as any)?.word_options?.word??null,answers:answerRows.map((a:any)=>({answer:a.answer_text,correct:a.is_correct,playerName:playerNames.get(a.player_id)??"Giocatore"}))};
  }
  return json({room:{id:room.id,code:room.code,status:room.status,timer_seconds:room.timer_seconds,current_round:room.current_round,current_turn:room.current_turn,turn_deadline:room.turn_deadline,host_user_id:room.host_user_id},players:players??[],isHost:room.host_user_id===user.id,ownPlayerId:membership.id,ownChoice:ownChoice?{envelope_code:ownChoice.envelope_code,word_option_id:ownChoice.word_option_id}:null,selectedCount:selectedCount??0,envelopes,turn,clues,secretWord,revealed});
 }

 return json({error:"Azione non ancora implementata",action:input.action??null},501);
});