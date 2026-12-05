import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { isSupabaseConfigured, supabase } from "./lib/supabase";

type Room = { id: string; code: string; status: string; timer_seconds: number };
type Player = { id: string; display_name: string; seat_no: number };
type Phase = "checking" | "ready" | "missing" | "error";
type Mode = "create" | "join";

export default function App() {
  const [phase, setPhase] = useState<Phase>("checking");
  const [mode, setMode] = useState<Mode>("create");
  const [displayName, setDisplayName] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [timerSeconds, setTimerSeconds] = useState(180);
  const [room, setRoom] = useState<Room | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let alive = true;
    async function initialize() {
      if (!isSupabaseConfigured || !supabase) {
        if (alive) setPhase("missing");
        return;
      }
      const { data, error } = await supabase.auth.getSession();
      if (error) {
        if (alive) { setPhase("error"); setMessage(error.message); }
        return;
      }
      if (!data.session) {
        const { error: authError } = await supabase.auth.signInAnonymously();
        if (authError) {
          if (alive) {
            setPhase("error");
            setMessage(authError.message.includes("anonymous")
              ? "L'accesso anonimo non è attivo in Supabase Auth."
              : authError.message);
          }
          return;
        }
      }
      if (alive) setPhase("ready");
    }
    void initialize();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!room || !supabase) return;
    let alive = true;
    const loadPlayers = async () => {
      const { data, error } = await supabase!
        .from("room_players")
        .select("id,display_name,seat_no")
        .eq("room_id", room.id)
        .order("seat_no");
      if (alive && !error && data) setPlayers(data as Player[]);
    };
    void loadPlayers();
    const channel = supabase.channel(`room-${room.id}`)
      .on("postgres_changes", {
        event: "INSERT", schema: "public", table: "room_events", filter: `room_id=eq.${room.id}`,
      }, () => { void loadPlayers(); })
      .subscribe();
    return () => {
      alive = false;
      void supabase!.removeChannel(channel);
    };
  }, [room]);

  async function submitRoomAction(event: FormEvent) {
    event.preventDefault();
    if (!supabase || busy) return;
    const name = displayName.trim();
    if (!name) { setMessage("Inserisci il tuo nome."); return; }
    if (mode === "join" && !/^[a-z0-9]{6}$/i.test(roomCode.trim())) {
      setMessage("Il codice della stanza deve contenere 6 caratteri.");
      return;
    }
    setBusy(true);
    setMessage("");
    const body = mode === "create"
      ? { action: "create_room", displayName: name, timerSeconds }
      : { action: "join_room", displayName: name, code: roomCode.trim().toUpperCase() };
    const { data, error } = await supabase.functions.invoke("game-api", { body });
    if (error) setMessage(error.message || "Non è stato possibile completare l'operazione.");
    else if (data?.room) setRoom(data.room as Room);
    else if (data?.error) setMessage(data.error);
    else setMessage("Risposta inattesa dal server.");
    setBusy(false);
  }

  const labels: Record<Phase, string> = {
    checking: "Collegamento in corso…",
    ready: "Connessione sicura attiva",
    missing: "Configurazione Supabase mancante",
    error: "Accesso non disponibile",
  };

  return <main className="page-shell">
    <header className="topbar">
      <span className="brand-mark">PN</span><span>PAROLA NASCOSTA</span>
      <span className="topbar-tag">MULTIPLAYER</span>
    </header>
    <section className="hero">
      <div className="hero-copy">
        <div className="eyebrow">GIOCA INSIEME. SCOPRI LA PAROLA.</div>
        <h1>Una parola.<br/><em>Infinite intuizioni.</em></h1>
        <p className="lead">Ascolta gli indizi, avvicinati alla soluzione e prova a essere il primo a trovarla.</p>
        <div className={`connection connection--${phase}`}><i/>{labels[phase]}</div>
      </div>
      <div className="game-card">
        {room ? <div className="room-created">
          <div className="card-kicker">LOBBY · IN ATTESA DEI GIOCATORI</div>
          <h2>La stanza è pronta</h2>
          <p>Condividi il codice con gli amici per farli entrare.</p>
          <div className="room-code">{room.code}</div>
          <div className="room-meta">Timer partita · {Math.round(room.timer_seconds / 60)} minuti</div>
          <button className="button" onClick={() => void navigator.clipboard.writeText(room.code)}>Copia codice</button>
          <div className="players-heading">GIOCATORI · {players.length}</div>
          <ul className="players-list">{players.map((player) =>
            <li key={player.id}><span className="player-dot"/>{player.display_name}{player.seat_no === 1 && <small>HOST</small>}</li>
          )}</ul>
          <p className="small-note">La lobby online è attiva. Le funzioni per avviare la partita e giocare i round sono in sviluppo.</p>
        </div> : <form onSubmit={submitRoomAction}>
          <div className="card-kicker">PRONTO A GIOCARE?</div>
          <div className="mode-tabs">
            <button type="button" className={mode === "create" ? "mode-tab active" : "mode-tab"} onClick={() => {setMode("create");setMessage("");}}>Crea stanza</button>
            <button type="button" className={mode === "join" ? "mode-tab active" : "mode-tab"} onClick={() => {setMode("join");setMessage("");}}>Entra con codice</button>
          </div>
          <h2>{mode === "create" ? "Crea una stanza" : "Unisciti agli amici"}</h2>
          <p className="card-description">{mode === "create" ? "Scegli il tuo nome e imposta la durata della partita." : "Inserisci il codice ricevuto e scegli il nome con cui apparirai nella lobby."}</p>
          <label htmlFor="displayName">Il tuo nome</label>
          <input id="displayName" maxLength={24} placeholder="Come ti chiamano gli amici?" value={displayName} onChange={e=>setDisplayName(e.target.value)} disabled={phase !== "ready" || busy}/>
          {mode === "create" ? <>
            <label htmlFor="timer">Durata del timer</label>
            <select id="timer" value={timerSeconds} onChange={e=>setTimerSeconds(Number(e.target.value))} disabled={phase !== "ready" || busy}>
              <option value={60}>1 minuto</option><option value={120}>2 minuti</option><option value={180}>3 minuti</option><option value={240}>4 minuti</option><option value={300}>5 minuti</option>
            </select>
          </> : <>
            <label htmlFor="roomCode">Codice stanza</label>
            <input id="roomCode" maxLength={6} autoCapitalize="characters" placeholder="ES. A4K9Q2" value={roomCode} onChange={e=>setRoomCode(e.target.value.toUpperCase())} disabled={phase !== "ready" || busy}/>
          </>}
          {message && <div className="form-message" role="alert">{message}</div>}
          <button className="button" type="submit" disabled={phase !== "ready" || busy}>{busy ? "Attendi…" : mode === "create" ? "Crea stanza" : "Entra nella stanza"} →</button>
          <div className="privacy-note">◇ Parole segrete e risposte restano protette sul server.</div>
        </form>}
      </div>
    </section>
    <section className="how-it-works">
      <div><span className="step-number">01</span><h3>Entra in partita</h3><p>Crea una stanza e invita chi vuoi con un semplice codice.</p></div>
      <div><span className="step-number">02</span><h3>Segui gli indizi</h3><p>Ogni indizio ti avvicina alla parola nascosta.</p></div>
      <div><span className="step-number">03</span><h3>Indovina insieme</h3><p>Invia la tua risposta in segreto e scopri il risultato con tutti.</p></div>
    </section>
    <footer>PAROLA NASCOSTA <span>·</span> MVP ONLINE</footer>
  </main>;
}