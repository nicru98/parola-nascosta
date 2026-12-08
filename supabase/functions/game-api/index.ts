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


 if(input.action==="benchmark_semantic_ab"){
  const apiKey=Deno.env.get("GEMINI_API_KEY");
  if(!apiKey)return json({error:"GEMINI_API_KEY non configurata"},503);
  const oldPrompt="Valuta la forza dell’associazione semantica tra la parola segreta e l’indizio in italiano, come farebbe una persona in un gioco di associazioni. Il punteggio misura quanto l’indizio fa pensare spontaneamente alla parola segreta, NON quanto è simile a un sinonimo. Usa tutta la scala e non essere eccessivamente prudente: 0-15 nessun legame; 16-35 legame remoto; 36-55 legame debole ma comprensibile; 56-70 associazione plausibile; 71-84 associazione chiara; 85-94 associazione forte e immediata; 95-100 associazione quasi inevitabile o elemento tipico/ distintivo. Ingredienti tipici, occasioni d’uso, oggetti caratteristici, forme di servizio e contesti culturalmente consolidati possono ottenere 90-99 anche se non sono sinonimi. Anche i contrari e le coppie di opposti devono essere riconosciuti come associazioni semantiche forti: se l’indizio è l’opposto diretto, convenzionale e inequivocabile della parola segreta (per esempio CALDO-FREDDO, ALTO-BASSO, BIANCO-NERO, GIORNO-NOTTE), assegna in genere 90-98, perché il legame concettuale è immediato. Non confondere però un semplice contrasto possibile o soggettivo con un vero contrario: in quel caso assegna un punteggio più moderato. Esempi di calibrazione: TORTA-CIOCCOLATO 90 (gusto/ingrediente comune); TORTA-COMPLEANNO 97 (occasione tipica); TORTA-CANDELINE 99 (elemento fortemente caratteristico); TORTA-FETTA 96 (modo tipico di servirla); TORTA-MELE 88 (variante/ingrediente riconoscibile); TORTA-NONNA 68 (associazione plausibile ma non universale). Questi esempi servono a calibrare la scala, non a indovinare sempre la parola torta. Non abbassare automaticamente il punteggio solo perché l’indizio non è un sinonimo. Valuta il significato nel suo contesto culturale italiano. Restituisci esclusivamente JSON valido con la chiave affinity e un numero intero da 0 a 100.";
  const newPrompt="Valuta in italiano da 0 a 100 quanto l’indizio richiama spontaneamente la parola segreta. Considera sinonimi e associazioni culturali o contestuali, ingredienti, occasioni, oggetti e usi tipici. Scala: 0-15 nullo; 16-35 remoto; 36-55 debole; 56-70 plausibile; 71-84 chiaro; 85-94 forte; 95-100 quasi inevitabile o distintivo. Ingredienti e contesti molto tipici possono valere 90-99. Contrari diretti e convenzionali (CALDO-FREDDO, ALTO-BASSO, BIANCO-NERO, GIORNO-NOTTE) valgono in genere 90-98; contrasti soggettivi o occasionali molto meno. Calibrazione: TORTA-CIOCCOLATO 90; TORTA-COMPLEANNO 97; TORTA-CANDELINE 99; TORTA-FETTA 96; TORTA-MELE 88; TORTA-NONNA 68. Gli esempi calibrano la scala. Restituisci solo JSON con affinity, intero da 0 a 100.";
  const cases=[{word:"TORTA",clue:"CANDELINE"},{word:"TORTA",clue:"NONNA"},{word:"CALDO",clue:"FREDDO"},{word:"MARE",clue:"OMBRELLONE"}];
  const call=async(variant:string,word:string,clue:string)=>{
   const started=Date.now();
   const body=variant==="A"
    ?{systemInstruction:{parts:[{text:oldPrompt}]},contents:[{role:"user",parts:[{text:JSON.stringify({parola_segreta:word,indizio:clue})}]}],generationConfig:{maxOutputTokens:64,thinkingConfig:{thinkingLevel:"MINIMAL"},responseMimeType:"application/json"}}
    :{systemInstruction:{parts:[{text:newPrompt}]},contents:[{role:"user",parts:[{text:"Parola segreta: "+word+"\\nIndizio: "+clue}]}],generationConfig:{maxOutputTokens:64,thinkingConfig:{thinkingLevel:"MINIMAL"},responseMimeType:"application/json",responseSchema:{type:"OBJECT",properties:{affinity:{type:"INTEGER"}},required:["affinity"]}}};
   try{
    const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",{method:"POST",headers:{"x-goog-api-key":apiKey,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
    const elapsedMs=Date.now()-started;
    if(!response.ok)return {variant,word,clue,elapsedMs,status:response.status};
    const data=await response.json(),candidate=data.candidates?.[0],raw=candidate?.content?.parts?.map((p:any)=>p.text??"").join("").trim()??"";
    let parsed:any=null;try{parsed=JSON.parse(raw)}catch{const m=raw.match(/"affinity"\\s*:\\s*(\\d{1,3})/);if(m)parsed={affinity:Number(m[1])}}
    return {variant,word,clue,elapsedMs,status:response.status,affinity:Number.isFinite(Number(parsed?.affinity))?Math.max(0,Math.min(100,Math.round(Number(parsed.affinity)))):null,finishReason:candidate?.finishReason??null};
   }catch(error){return {variant,word,clue,elapsedMs:Date.now()-started,error:String(error)}}
  };
  const results:any[]=[];
  for(let i=0;i<cases.length;i++){
   const first=i%2===0?"A":"B",second=first==="A"?"B":"A";
   results.push(await call(first,cases[i].word,cases[i].clue));
   results.push(await call(second,cases[i].word,cases[i].clue));
  }
  console.log("benchmark_semantic_ab_result",JSON.stringify({benchmark:"Gemini 3.5 Flash Lite — configurazione storica A vs attuale B",results}));
  return json({benchmark:"Gemini 3.5 Flash Lite — configurazione storica A vs attuale B",note:"Solo diagnostica; nessuna partita o tabella modificata.",results});
 }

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
  return json({serverNow:new Date().toISOString(),room:{id:room.id,code:room.code,status:room.status,timer_seconds:room.timer_seconds,current_round:room.current_round,current_turn:room.current_turn,turn_deadline:room.turn_deadline,host_user_id:room.host_user_id},players:players??[],isHost:room.host_user_id===user.id,ownPlayerId:membership.id,ownChoice:ownChoice?{envelope_code:ownChoice.envelope_code,word_option_id:ownChoice.word_option_id}:null,ownEnvelope,canReserveEnvelope,selectionPlayerName,selectedPlayerIds,selectedCount:selectedCount??0,envelopes,turn,clues,secretWord,revealed,previousAnswers});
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
  console.log("submit_clue lookup_ms",Date.now()-lookupStartedAt);
  let affinity:number;
  const semanticStartedAt=Date.now();
  try{
   const requestBody={systemInstruction:{parts:[{text:"Valuta in italiano da 0 a 100 quanto l’indizio richiama spontaneamente la parola segreta. Considera sinonimi e associazioni culturali o contestuali, ingredienti, occasioni, oggetti e usi tipici. Scala: 0-15 nullo; 16-35 remoto; 36-55 debole; 56-70 plausibile; 71-84 chiaro; 85-94 forte; 95-100 quasi inevitabile o distintivo. Ingredienti e contesti molto tipici possono valere 90-99. Contrari diretti e convenzionali (CALDO-FREDDO, ALTO-BASSO, BIANCO-NERO, GIORNO-NOTTE) valgono in genere 90-98; contrasti soggettivi o occasionali molto meno. Calibrazione: TORTA-CIOCCOLATO 90; TORTA-COMPLEANNO 97; TORTA-CANDELINE 99; TORTA-FETTA 96; TORTA-MELE 88; TORTA-NONNA 68. Gli esempi calibrano la scala. Restituisci solo JSON con affinity, intero da 0 a 100."}]},contents:[{role:"user",parts:[{text:"Parola segreta: "+wordRow.word+"\nIndizio: "+clueText}]}],generationConfig:{maxOutputTokens:64,thinkingConfig:{thinkingLevel:"MINIMAL"},responseMimeType:"application/json",responseSchema:{type:"OBJECT",properties:{affinity:{type:"INTEGER"}},required:["affinity"]}}};
   let aiResponse=await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",{method:"POST",headers:{"x-goog-api-key":apiKey,"Content-Type":"application/json"},body:JSON.stringify(requestBody),signal:AbortSignal.timeout(20000)});
   if(aiResponse.status===429||aiResponse.status===503){
    await new Promise(resolve=>setTimeout(resolve,700));
    aiResponse=await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",{method:"POST",headers:{"x-goog-api-key":apiKey,"Content-Type":"application/json"},body:JSON.stringify(requestBody),signal:AbortSignal.timeout(20000)});
   }
   if(!aiResponse.ok){console.error("semantic provider error",aiResponse.status);return json({error:"Il servizio di valutazione semantica non è momentaneamente disponibile. Riprova."},502)}
   const aiData=await aiResponse.json();
   const candidate=aiData.candidates?.[0];
   const rawText=candidate?.content?.parts?.map((part:any)=>part.text??"").join("").trim()??"";
   let parsed:any=null;
   try{parsed=JSON.parse(rawText)}catch{
    const match=rawText.match(/"affinity"\s*:\s*(\d{1,3})/);
    if(match)parsed={affinity:Number(match[1])};
   }
   affinity=Number(parsed?.affinity);
   if(!Number.isFinite(affinity)){console.error("semantic response invalid",JSON.stringify({finishReason:candidate?.finishReason,hasText:Boolean(rawText),textLength:rawText.length}));throw new Error("Invalid semantic score")}
   affinity=Math.max(0,Math.min(100,Math.round(affinity)));
   console.log("submit_clue semantic_ms",Date.now()-semanticStartedAt);
  }catch(error){console.error("semantic evaluation failed",String(error));return json({error:"Non è stato possibile completare la valutazione semantica. Riprova."},502)}
  const recordStartedAt=Date.now();
  const {data:recorded,error:recordError}=await admin.rpc("record_turn_clue",{p_turn_id:turnId,p_user_id:user.id,p_clue_text:clueText,p_affinity:affinity});
  if(recordError){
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