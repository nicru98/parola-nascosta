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
 const token=authHeader.replace(/^Bearer\s+/i,"");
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
 return json({error:"Azione non ancora implementata",action:input.action??null},501);
});