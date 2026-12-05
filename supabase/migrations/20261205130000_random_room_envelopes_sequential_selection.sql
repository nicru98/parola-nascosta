-- Random, room-specific envelopes. Each player gets exactly one irreversible envelope.
create table if not exists public.room_envelopes (
 id uuid primary key default gen_random_uuid(),
 room_id uuid not null references public.rooms(id) on delete cascade,
 envelope_no integer not null,
 assigned_player_id uuid references public.room_players(id) on delete set null,
 reserved_at timestamptz,
 unique(room_id,envelope_no),
 unique(room_id,assigned_player_id),
 unique(room_id,id)
);
create table if not exists public.room_envelope_words (
 envelope_id uuid not null references public.room_envelopes(id) on delete cascade,
 word_option_id uuid not null references public.word_options(id),
 primary key(envelope_id,word_option_id)
);
alter table public.secret_word_choices add column if not exists room_envelope_id uuid;
do $$ begin
 if not exists(select 1 from pg_constraint where conname='secret_word_choices_room_envelope_fk') then
  alter table public.secret_word_choices add constraint secret_word_choices_room_envelope_fk
  foreign key(room_id,room_envelope_id) references public.room_envelopes(room_id,id);
 end if;
end $$;
create index if not exists room_envelopes_room_idx on public.room_envelopes(room_id,envelope_no);
alter table public.room_envelopes enable row level security;
alter table public.room_envelope_words enable row level security;
revoke all on public.room_envelopes,public.room_envelope_words,public.secret_word_choices from public,anon,authenticated;
grant all on public.room_envelopes,public.room_envelope_words,public.secret_word_choices to service_role;
-- Curated Italian common-word pool; no proper names. Four distinct words are sampled per envelope.
insert into public.word_options(envelope_code,word,normalized_word,active) values
('POOL','acqua','acqua',true),
('POOL','aereo','aereo',true),
('POOL','ago','ago',true),
('POOL','ala','ala',true),
('POOL','albero','albero',true),
('POOL','anello','anello',true),
('POOL','aquilone','aquilone',true),
('POOL','arancia','arancia',true),
('POOL','armadio','armadio',true),
('POOL','arpa','arpa',true),
('POOL','asciugamano','asciugamano',true),
('POOL','asino','asino',true),
('POOL','autobus','autobus',true),
('POOL','balcone','balcone',true),
('POOL','bambola','bambola',true),
('POOL','barca','barca',true),
('POOL','batteria','batteria',true),
('POOL','bicchiere','bicchiere',true),
('POOL','bicicletta','bicicletta',true),
('POOL','biscotto','biscotto',true),
('POOL','borsa','borsa',true),
('POOL','bosco','bosco',true),
('POOL','botte','botte',true),
('POOL','bottiglia','bottiglia',true),
('POOL','bracciale','bracciale',true),
('POOL','braccio','braccio',true),
('POOL','brina','brina',true),
('POOL','burro','burro',true),
('POOL','camera','camera',true),
('POOL','campana','campana',true),
('POOL','candela','candela',true),
('POOL','cane','cane',true),
('POOL','cappello','cappello',true),
('POOL','carota','carota',true),
('POOL','cartone','cartone',true),
('POOL','casa','casa',true),
('POOL','cassetta','cassetta',true),
('POOL','cassetto','cassetto',true),
('POOL','castello','castello',true),
('POOL','catena','catena',true),
('POOL','cavallo','cavallo',true),
('POOL','cavolfiore','cavolfiore',true),
('POOL','cerchio','cerchio',true),
('POOL','cervo','cervo',true),
('POOL','cestino','cestino',true),
('POOL','chiave','chiave',true),
('POOL','chitarra','chitarra',true),
('POOL','cielo','cielo',true),
('POOL','cigno','cigno',true),
('POOL','cintura','cintura',true),
('POOL','cioccolato','cioccolato',true),
('POOL','collana','collana',true),
('POOL','colonna','colonna',true),
('POOL','colore','colore',true),
('POOL','coltello','coltello',true),
('POOL','cometa','cometa',true),
('POOL','computer','computer',true),
('POOL','conchiglia','conchiglia',true),
('POOL','coniglio','coniglio',true),
('POOL','coperta','coperta',true),
('POOL','corallo','corallo',true),
('POOL','corda','corda',true),
('POOL','cornice','cornice',true),
('POOL','corona','corona',true),
('POOL','crostata','crostata',true),
('POOL','cubo','cubo',true),
('POOL','cucchiaio','cucchiaio',true),
('POOL','cuore','cuore',true),
('POOL','cuscino','cuscino',true),
('POOL','dado','dado',true),
('POOL','delfino','delfino',true),
('POOL','dentifricio','dentifricio',true),
('POOL','deserto','deserto',true),
('POOL','diario','diario',true),
('POOL','dinosauro','dinosauro',true),
('POOL','dito','dito',true),
('POOL','divano','divano',true),
('POOL','dondolo','dondolo',true),
('POOL','drago','drago',true),
('POOL','duna','duna',true),
('POOL','elefante','elefante',true),
('POOL','elica','elica',true),
('POOL','elicottero','elicottero',true),
('POOL','erba','erba',true),
('POOL','esca','esca',true),
('POOL','estate','estate',true),
('POOL','etichetta','etichetta',true),
('POOL','farfalla','farfalla',true),
('POOL','faro','faro',true),
('POOL','fazzoletto','fazzoletto',true),
('POOL','ferro','ferro',true),
('POOL','finestra','finestra',true),
('POOL','fiore','fiore',true),
('POOL','fischietto','fischietto',true),
('POOL','fiume','fiume',true),
('POOL','fontana','fontana',true),
('POOL','forchetta','forchetta',true),
('POOL','forno','forno',true),
('POOL','fotografia','fotografia',true),
('POOL','fragola','fragola',true),
('POOL','frigorifero','frigorifero',true),
('POOL','frusta','frusta',true),
('POOL','fumetto','fumetto',true),
('POOL','fune','fune',true),
('POOL','fungo','fungo',true),
('POOL','furgone','furgone',true),
('POOL','gabbia','gabbia',true),
('POOL','gallo','gallo',true),
('POOL','gamba','gamba',true),
('POOL','gambero','gambero',true),
('POOL','garage','garage',true),
('POOL','gatto','gatto',true),
('POOL','gelato','gelato',true),
('POOL','gemma','gemma',true),
('POOL','giacca','giacca',true),
('POOL','giardino','giardino',true),
('POOL','giornale','giornale',true),
('POOL','giostra','giostra',true),
('POOL','girandola','girandola',true),
('POOL','gomitolo','gomitolo',true),
('POOL','gomma','gomma',true),
('POOL','grano','grano',true),
('POOL','grembiule','grembiule',true),
('POOL','guanto','guanto',true),
('POOL','gufo','gufo',true),
('POOL','guscio','guscio',true),
('POOL','imbuto','imbuto',true),
('POOL','incenso','incenso',true),
('POOL','ingranaggio','ingranaggio',true),
('POOL','isola','isola',true),
('POOL','istrice','istrice',true),
('POOL','lampada','lampada',true),
('POOL','lana','lana',true),
('POOL','lastra','lastra',true),
('POOL','latte','latte',true),
('POOL','lavagna','lavagna',true),
('POOL','lavatrice','lavatrice',true),
('POOL','legno','legno',true),
('POOL','lente','lente',true),
('POOL','lenzuolo','lenzuolo',true),
('POOL','leone','leone',true),
('POOL','lepre','lepre',true),
('POOL','lettera','lettera',true),
('POOL','libro','libro',true),
('POOL','limone','limone',true),
('POOL','lingua','lingua',true),
('POOL','lucchetto','lucchetto',true),
('POOL','lumaca','lumaca',true),
('POOL','luna','luna',true),
('POOL','lupo','lupo',true),
('POOL','macchina','macchina',true),
('POOL','maglia','maglia',true),
('POOL','magnete','magnete',true),
('POOL','mais','mais',true),
('POOL','mappa','mappa',true),
('POOL','martello','martello',true),
('POOL','maschera','maschera',true),
('POOL','matita','matita',true),
('POOL','mattone','mattone',true),
('POOL','medaglia','medaglia',true),
('POOL','medusa','medusa',true),
('POOL','mela','mela',true),
('POOL','melone','melone',true),
('POOL','mensola','mensola',true),
('POOL','mercato','mercato',true),
('POOL','microfono','microfono',true),
('POOL','miele','miele',true),
('POOL','minestra','minestra',true),
('POOL','moneta','moneta',true),
('POOL','montagna','montagna',true),
('POOL','morsa','morsa',true),
('POOL','mosca','mosca',true),
('POOL','motore','motore',true),
('POOL','motoscafo','motoscafo',true),
('POOL','mouse','mouse',true),
('POOL','mulino','mulino',true),
('POOL','muro','muro',true),
('POOL','nastro','nastro',true),
('POOL','nave','nave',true),
('POOL','neve','neve',true),
('POOL','nido','nido',true),
('POOL','nocciola','nocciola',true),
('POOL','noce','noce',true),
('POOL','nodo','nodo',true),
('POOL','notte','notte',true),
('POOL','numero','numero',true),
('POOL','nuvola','nuvola',true),
('POOL','oca','oca',true),
('POOL','occhiali','occhiali',true),
('POOL','ombrello','ombrello',true),
('POOL','onda','onda',true),
('POOL','orologio','orologio',true),
('POOL','orso','orso',true),
('POOL','ortaggio','ortaggio',true),
('POOL','ostrica','ostrica',true),
('POOL','ovetto','ovetto',true),
('POOL','padella','padella',true),
('POOL','palla','palla',true),
('POOL','pallone','pallone',true),
('POOL','pancake','pancake',true),
('POOL','pane','pane',true),
('POOL','pantalone','pantalone',true),
('POOL','paracadute','paracadute',true),
('POOL','parete','parete',true),
('POOL','pasta','pasta',true),
('POOL','pattino','pattino',true),
('POOL','pecora','pecora',true),
('POOL','pedale','pedale',true),
('POOL','penna','penna',true),
('POOL','pentola','pentola',true),
('POOL','pera','pera',true),
('POOL','pesca','pesca',true),
('POOL','pesce','pesce',true),
('POOL','pianeta','pianeta',true),
('POOL','piede','piede',true),
('POOL','pietra','pietra',true),
('POOL','pila','pila',true),
('POOL','pinza','pinza',true),
('POOL','pioggia','pioggia',true),
('POOL','piuma','piuma',true),
('POOL','piumino','piumino',true),
('POOL','pizza','pizza',true),
('POOL','plastica','plastica',true),
('POOL','pneumatico','pneumatico',true),
('POOL','ponte','ponte',true),
('POOL','porta','porta',true),
('POOL','portafoglio','portafoglio',true),
('POOL','prato','prato',true),
('POOL','profumo','profumo',true),
('POOL','pulce','pulce',true),
('POOL','pupazzo','pupazzo',true),
('POOL','quaderno','quaderno',true),
('POOL','quadrato','quadrato',true),
('POOL','quadro','quadro',true),
('POOL','quaglia','quaglia',true),
('POOL','quercia','quercia',true),
('POOL','radio','radio',true),
('POOL','ragnatela','ragnatela',true),
('POOL','ramo','ramo',true),
('POOL','rana','rana',true),
('POOL','razzo','razzo',true),
('POOL','remo','remo',true),
('POOL','rete','rete',true),
('POOL','riccio','riccio',true),
('POOL','rifugio','rifugio',true),
('POOL','righello','righello',true),
('POOL','riso','riso',true),
('POOL','robot','robot',true),
('POOL','roccia','roccia',true),
('POOL','rosa','rosa',true),
('POOL','rubinetto','rubinetto',true),
('POOL','rullo','rullo',true),
('POOL','ruota','ruota',true),
('POOL','sabbia','sabbia',true),
('POOL','sacchetto','sacchetto',true),
('POOL','salamandra','salamandra',true),
('POOL','sale','sale',true),
('POOL','salvadanaio','salvadanaio',true),
('POOL','scarpa','scarpa',true),
('POOL','scatola','scatola',true),
('POOL','sciarpa','sciarpa',true),
('POOL','scoglio','scoglio',true),
('POOL','scopa','scopa',true),
('POOL','scudo','scudo',true),
('POOL','scultura','scultura',true),
('POOL','secchio','secchio',true),
('POOL','sedia','sedia',true),
('POOL','semaforo','semaforo',true),
('POOL','seme','seme',true),
('POOL','serpente','serpente',true),
('POOL','serratura','serratura',true),
('POOL','seta','seta',true),
('POOL','sfera','sfera',true),
('POOL','sirena','sirena',true),
('POOL','slitta','slitta',true),
('POOL','sole','sole',true),
('POOL','sonaglio','sonaglio',true),
('POOL','spazzola','spazzola',true),
('POOL','spazzolino','spazzolino',true),
('POOL','specchio','specchio',true),
('POOL','spilla','spilla',true),
('POOL','spina','spina',true),
('POOL','spugna','spugna',true),
('POOL','squalo','squalo',true),
('POOL','stampo','stampo',true),
('POOL','stella','stella',true),
('POOL','stendino','stendino',true),
('POOL','stivale','stivale',true),
('POOL','strada','strada',true),
('POOL','strumento','strumento',true),
('POOL','succo','succo',true),
('POOL','sveglia','sveglia',true),
('POOL','tabellone','tabellone',true),
('POOL','tappeto','tappeto',true),
('POOL','tastiera','tastiera',true),
('POOL','tavolo','tavolo',true),
('POOL','tazza','tazza',true),
('POOL','telefono','telefono',true),
('POOL','telescopio','telescopio',true),
('POOL','tempesta','tempesta',true),
('POOL','tenda','tenda',true),
('POOL','termometro','termometro',true),
('POOL','tesoro','tesoro',true),
('POOL','tetto','tetto',true),
('POOL','tigre','tigre',true),
('POOL','timbro','timbro',true),
('POOL','torcia','torcia',true),
('POOL','torta','torta',true),
('POOL','trampolino','trampolino',true),
('POOL','trattore','trattore',true),
('POOL','treno','treno',true),
('POOL','triangolo','triangolo',true),
('POOL','tromba','tromba',true),
('POOL','tubo','tubo',true),
('POOL','tulipano','tulipano',true),
('POOL','tunnel','tunnel',true),
('POOL','tuta','tuta',true),
('POOL','ufficio','ufficio',true),
('POOL','uncino','uncino',true),
('POOL','uniforme','uniforme',true),
('POOL','universo','universo',true),
('POOL','uva','uva',true),
('POOL','vacanza','vacanza',true),
('POOL','valigia','valigia',true),
('POOL','vaso','vaso',true),
('POOL','vela','vela',true),
('POOL','ventaglio','ventaglio',true),
('POOL','ventilatore','ventilatore',true),
('POOL','verme','verme',true),
('POOL','vetro','vetro',true),
('POOL','viola','viola',true),
('POOL','violino','violino',true),
('POOL','visiera','visiera',true),
('POOL','volano','volano',true),
('POOL','vulcano','vulcano',true),
('POOL','zaino','zaino',true),
('POOL','zanzara','zanzara',true),
('POOL','zattera','zattera',true),
('POOL','zebra','zebra',true),
('POOL','zoccolo','zoccolo',true),
('POOL','zolla','zolla',true),
('POOL','zucca','zucca',true),
('POOL','zucchero','zucchero',true)
on conflict (envelope_code,normalized_word) do update set word=excluded.word,active=true;
CREATE OR REPLACE FUNCTION public.choose_room_envelope_word(p_room_id uuid, p_user_id uuid, p_word_option_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_room public.rooms%rowtype; v_player public.room_players%rowtype; v_envelope public.room_envelopes%rowtype; v_word public.word_options%rowtype; v_expected uuid;
begin
 select * into v_room from public.rooms where id=p_room_id for update;
 if not found then raise exception 'ROOM_NOT_FOUND'; end if;
 if v_room.status<>'word_selection' then raise exception 'WORD_SELECTION_NOT_OPEN'; end if;
 select * into v_player from public.room_players where room_id=p_room_id and user_id=p_user_id;
 if not found then raise exception 'NOT_ROOM_MEMBER'; end if;
 select p.id into v_expected from public.room_players p
 where p.room_id=p_room_id and not exists(select 1 from public.secret_word_choices c where c.room_id=p_room_id and c.player_id=p.id)
 order by p.seat_no limit 1;
 if v_expected is distinct from v_player.id then raise exception 'NOT_YOUR_SELECTION_TURN'; end if;
 select * into v_envelope from public.room_envelopes where room_id=p_room_id and assigned_player_id=v_player.id;
 if not found then raise exception 'ENVELOPE_NOT_RESERVED'; end if;
 select w.* into v_word from public.word_options w join public.room_envelope_words ew on ew.word_option_id=w.id
 where ew.envelope_id=v_envelope.id and w.id=p_word_option_id;
 if not found then raise exception 'WORD_NOT_IN_YOUR_ENVELOPE'; end if;
 insert into public.secret_word_choices(room_id,player_id,envelope_code,word_option_id,normalized_word,room_envelope_id)
 values(p_room_id,v_player.id,'BUSTA-'||v_envelope.envelope_no,v_word.id,v_word.normalized_word,v_envelope.id);
 insert into public.room_events(room_id,event_type,payload) values(p_room_id,'player_word_selected',jsonb_build_object('playerId',v_player.id));
 return jsonb_build_object('ok',true,'envelopeNo',v_envelope.envelope_no);
end $function$


CREATE OR REPLACE FUNCTION public.prepare_room_envelopes(p_room_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_room public.rooms%rowtype; v_count integer; v_pool integer;
begin
 select * into v_room from public.rooms where id=p_room_id for update;
 if not found then raise exception 'ROOM_NOT_FOUND'; end if;
 if v_room.host_user_id<>p_user_id then raise exception 'NOT_HOST'; end if;
 if v_room.status<>'lobby' then raise exception 'ROOM_NOT_LOBBY'; end if;
 select count(*) into v_count from public.room_players where room_id=p_room_id;
 if v_count<2 then raise exception 'NOT_ENOUGH_PLAYERS'; end if;
 select count(*) into v_pool from public.word_options where active and envelope_code='POOL';
 if v_pool < v_count*4 then raise exception 'WORD_POOL_TOO_SMALL'; end if;
 delete from public.room_envelopes where room_id=p_room_id;
 with selected as (
  select id, row_number() over(order by random()) rn
  from (select id from public.word_options where active and envelope_code='POOL' order by random() limit v_count*4) x
 ), grouped as (
  select ((rn-1)/4)+1 envelope_no,id from selected
 ), inserted as (
  insert into public.room_envelopes(room_id,envelope_no)
  select p_room_id,gs.n from generate_series(1,v_count) as gs(n) returning id,envelope_no
 )
 insert into public.room_envelope_words(envelope_id,word_option_id)
 select i.id,g.id from inserted i join grouped g on g.envelope_no=i.envelope_no;
 update public.rooms set status='word_selection' where id=p_room_id and status='lobby';
 if not found then raise exception 'ROOM_NOT_LOBBY'; end if;
 insert into public.room_events(room_id,event_type,payload) values(p_room_id,'word_selection_started',jsonb_build_object('envelopes',v_count));
 return jsonb_build_object('ok',true,'status','word_selection','envelopes',v_count);
end $function$


CREATE OR REPLACE FUNCTION public.reserve_room_envelope(p_room_id uuid, p_user_id uuid, p_envelope_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_room public.rooms%rowtype; v_player public.room_players%rowtype; v_expected uuid; v_assigned uuid; v_words jsonb;
begin
 select * into v_room from public.rooms where id=p_room_id for update;
 if not found then raise exception 'ROOM_NOT_FOUND'; end if;
 if v_room.status<>'word_selection' then raise exception 'WORD_SELECTION_NOT_OPEN'; end if;
 select * into v_player from public.room_players where room_id=p_room_id and user_id=p_user_id;
 if not found then raise exception 'NOT_ROOM_MEMBER'; end if;
 if exists(select 1 from public.secret_word_choices c where c.room_id=p_room_id and c.player_id=v_player.id) then raise exception 'WORD_ALREADY_CHOSEN'; end if;
 -- Keep the same player in control until they have selected one of the four words.
 select p.id into v_expected from public.room_players p
 where p.room_id=p_room_id and not exists(select 1 from public.secret_word_choices c where c.room_id=p_room_id and c.player_id=p.id)
 order by p.seat_no limit 1;
 if v_expected is distinct from v_player.id then raise exception 'NOT_YOUR_SELECTION_TURN'; end if;
 if exists(select 1 from public.room_envelopes where room_id=p_room_id and assigned_player_id=v_player.id) then raise exception 'ENVELOPE_ALREADY_RESERVED'; end if;
 select assigned_player_id into v_assigned from public.room_envelopes where id=p_envelope_id and room_id=p_room_id for update;
 if not found then raise exception 'ENVELOPE_NOT_FOUND'; end if;
 if v_assigned is not null then raise exception 'ENVELOPE_ALREADY_TAKEN'; end if;
 update public.room_envelopes set assigned_player_id=v_player.id,reserved_at=now() where id=p_envelope_id;
 select jsonb_agg(jsonb_build_object('id',w.id,'word',w.word) order by random()) into v_words
 from public.room_envelope_words ew join public.word_options w on w.id=ew.word_option_id where ew.envelope_id=p_envelope_id;
 insert into public.room_events(room_id,event_type,payload) values(p_room_id,'envelope_reserved',jsonb_build_object('playerId',v_player.id));
 return jsonb_build_object('envelopeId',p_envelope_id,'envelopeNo',(select envelope_no from public.room_envelopes where id=p_envelope_id),'words',coalesce(v_words,'[]'::jsonb));
end $function$

revoke all on function public.prepare_room_envelopes(uuid,uuid) from public,anon,authenticated;
revoke all on function public.reserve_room_envelope(uuid,uuid,uuid) from public,anon,authenticated;
revoke all on function public.choose_room_envelope_word(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.prepare_room_envelopes(uuid,uuid) to service_role;
grant execute on function public.reserve_room_envelope(uuid,uuid,uuid) to service_role;
grant execute on function public.choose_room_envelope_word(uuid,uuid,uuid) to service_role;
