import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { isSupabaseConfigured, supabase } from "./lib/supabase";

type Player = { id: string; display_name: string; seat_no: number; score: number };
type Envelope = { id: string; code: string; available: boolean };
type Turn = {
  id: string; round_no: number; turn_no: number; proposer_player_id: string;
  status: "clue" | "guessing" | "revealed" | "expired"; failed_attempts: number;
  guess_round: number; deadline_at: string | null; myAnswerSubmitted?: boolean;
};
type Revealed = {
  round: number; turn: number; word: string | null; timedOut?: boolean;
  answers: { answer: string; correct: boolean; playerName: string }[];
};
type PreviousAnswers = { guessRound: number; answers: { answer: string; correct: boolean; playerName: string }[] };
type GameState = {
  room: { id: string; code: string; status: string; timer_seconds: number;
    current_round: number; current_turn: number; turn_deadline: string | null; host_user_id: string };
  players: Player[]; isHost: boolean; ownPlayerId: string; ownChoice: { envelope_code: string; word_option_id: string } | null;
  selectedCount: number; selectionPlayerName: string | null; selectedPlayerIds: string[]; envelopes: Envelope[]; ownEnvelope: { id: string; code: string; words: { id: string; word: string }[] } | null; canReserveEnvelope: boolean; turn: Turn | null; clues: { id: string; clue_text: string; affinity_percent: number | null }[];
  secretWord: string | null; revealed: Revealed | null; previousAnswers?: PreviousAnswers | null;
  rematchInvite?: { requestId: string } | null;
  rematchRoom?: { id: string; code: string; status: string; timer_seconds: number; current_round: number; current_turn: number; turn_deadline: string | null; host_user_id: string } | null;
  rematchRequestPending?: boolean;
};
type Phase = "checking" | "ready" | "missing" | "error";

type Mode = "create" | "join";

const ROOM_SESSION_KEY = "parola-nascosta:active-room";

const roastComments: Record<string, string[]> = {
  first: ["Gli altri hanno partecipato. Tu hai giocato.", "Hai vinto. Adesso prova a restare umile. Impossibile, lo sappiamo.", "Uno solo poteva capirci qualcosa. A quanto pare."],
  second: ["Secondo posto: abbastanza bravo da rosicare.", "A un passo dalla gloria. Hai inciampato proprio lì.", "L'argento è elegante. La sconfitta un po' meno."],
  third: ["Sul podio. Non chiediamo come.", "Medaglia di bronzo: almeno qualcosa luccica.", "Hai evitato la figuraccia completa. Per un soffio."],
  middle: ["Il podio ti ha visto e ha cambiato strada.", "Una prestazione difficile da spiegare anche agli esperti.", "Hai confuso la strategia con l'improvvisazione.", "Non eri qui per vincere. Si è visto.", "Il talento c'era. Deve aver parcheggiato lontano."],
  last: ["Complimenti: hai perso anche contro chi improvvisava.", "Ultimo, ma con una costanza invidiabile.", "Hai trovato il modo di rendere facile la vittoria agli altri.", "La classifica ti ha messo in fondo per non disturbarti."],
};
function stableComment(playerId: string, pool: string[]) {
  const hash = [...playerId].reduce((value, char) => (value * 31 + char.charCodeAt(0)) >>> 0, 0);
  return pool[hash % pool.length];
}


export default function App() {
  const [phase, setPhase] = useState<Phase>("checking");
  const [mode, setMode] = useState<Mode>("create");
  const [showEntryForm, setShowEntryForm] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [timerSeconds, setTimerSeconds] = useState(120);
  const [room, setRoom] = useState<GameState["room"] | null>(null);
  const [state, setState] = useState<GameState | null>(null);
  const [selectedWord, setSelectedWord] = useState("");
  const [clueText, setClueText] = useState("");
  const [answerText, setAnswerText] = useState("");
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [message, setMessage] = useState("");
  const [now, setNow] = useState(Date.now());
  const [serverClockOffset, setServerClockOffset] = useState(0);
  const [showTimeoutNotice, setShowTimeoutNotice] = useState(false);
  const [rematchResponding, setRematchResponding] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);

  useEffect(() => {
    const invitedRoom = new URLSearchParams(window.location.search).get("room");
    if (invitedRoom && /^[a-z0-9]{6}$/i.test(invitedRoom)) {
      setMode("join");
      setRoomCode(invitedRoom.toUpperCase());
      setShowEntryForm(true);
    }
  }, []);


  useEffect(() => {
    let alive = true;
    async function initialize() {
      if (!isSupabaseConfigured || !supabase) { if (alive) setPhase("missing"); return; }
      const { data, error } = await supabase.auth.getSession();
      if (error) { if (alive) { setPhase("error"); setMessage(error.message); } return; }
      if (!data.session) {
        const { error: authError } = await supabase.auth.signInAnonymously();
        if (authError) {
          if (alive) { setPhase("error"); setMessage(authError.message.includes("anonymous") ? "L'accesso anonimo non è attivo in Supabase Auth." : authError.message); }
          return;
        }
      }
      if (alive) {
        setPhase("ready");
        // If this is not an invitation to another room, restore the player's last room.
        const invitedRoom = new URLSearchParams(window.location.search).get("room");
        if (!invitedRoom) {
          try {
            const saved = localStorage.getItem(ROOM_SESSION_KEY);
            if (saved) {
              const session = JSON.parse(saved) as { code?: string; displayName?: string };
              if (session.code && session.displayName) {
                const { data: restored, error: restoreError } = await supabase.functions.invoke("game-api", {
                  body: { action: "join_room", code: session.code, displayName: session.displayName },
                });
                if (alive && !restoreError && restored?.room) {
                  setRoom(restored.room as GameState["room"]);
                  setDisplayName(session.displayName);
                  setRoomCode(session.code);
                } else if (alive && restored?.error?.includes("Stanza non trovata")) {
                  localStorage.removeItem(ROOM_SESSION_KEY);
                }
              } else {
                localStorage.removeItem(ROOM_SESSION_KEY);
              }
            }
          } catch (restoreError) {
            console.warn("Room restoration skipped", restoreError);
          }
        }
      }
    }
    void initialize();
    return () => { alive = false; };
  }, []);

  const refreshState = useCallback(async () => {
    if (!room || !supabase) return;
    const requestStartedAt = Date.now();
    const { data, error } = await supabase.functions.invoke("game-api", { body: { action: "get_game_state", roomId: room.id } });
    const requestFinishedAt = Date.now();
    if (error) { setMessage(error.message || "Impossibile aggiornare la partita."); return; }
    if (data?.room) {
      if (data.rematchRoom?.id && data.rematchRoom.id !== room.id && data.isHost) {
        const nextRoom = data.rematchRoom as GameState["room"];
        setRoom(nextRoom);
        try { localStorage.setItem(ROOM_SESSION_KEY, JSON.stringify({ code: nextRoom.code, displayName })); } catch {}
        return;
      }
      if (data.serverNow) {
        const midpoint = requestStartedAt + (requestFinishedAt - requestStartedAt) / 2;
        setServerClockOffset(new Date(data.serverNow).getTime() - midpoint);
      }
      setState(data as GameState);
    }
  }, [room]);

  useEffect(() => {
    if (!room || !supabase) return;
    void refreshState();
    const timer = window.setInterval(() => { void refreshState(); }, 1500);
    return () => window.clearInterval(timer);
  }, [room, refreshState]);

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(interval);
  }, []);
  useEffect(() => {
    if (!state?.revealed?.timedOut) return;
    setShowTimeoutNotice(true);
    const timeout = window.setTimeout(() => setShowTimeoutNotice(false), 5000);
    return () => window.clearTimeout(timeout);
  }, [state?.revealed?.round, state?.revealed?.turn, state?.revealed?.timedOut]);

  const remainingSeconds = useMemo(() => {
    const deadline = state?.turn?.status === "guessing" ? (state.turn.deadline_at ?? state.room.turn_deadline) : null;
    if (!deadline) return null;
    return Math.max(0, Math.ceil((new Date(deadline).getTime() - (now + serverClockOffset)) / 1000));
  }, [state, now, serverClockOffset]);
  const timerUrgencyStyle = useMemo(() => {
    if (remainingSeconds === null || remainingSeconds > 30) return undefined;
    const progress = (30 - remainingSeconds) / 30;
    const start = [196, 59, 50], end = [127, 23, 23];
    const rgb = start.map((value, index) => Math.round(value + (end[index] - value) * progress));
    return { color: `rgb(${rgb.join(",")})`, backgroundColor: `rgba(${rgb.join(",")},${0.12 + progress * 0.1})` };
  }, [remainingSeconds]);

  async function invokeAction(body: Record<string, unknown>, success?: (data: any) => void) {
    if (!supabase) { setMessage("Connessione al server non disponibile. Ricarica la pagina."); return; }
    if (busy) { setMessage("Un'operazione è già in corso. Attendi qualche secondo."); return; }
    setBusy(true); setMessage("");
    try {
      const { data, error } = await supabase.functions.invoke("game-api", { body });
      if (error) {
        console.error("game-api invoke failed", error);
        let serverMessage: string | undefined;
        try {
          const response = (error as any).context;
          if (response && typeof response.clone === "function") {
            const payload = await response.clone().json();
            if (typeof payload?.error === "string") serverMessage = payload.error;
          }
        } catch { /* Usa il messaggio standard se il server non restituisce JSON leggibile. */ }
        setMessage(serverMessage || error.message || "Il server non ha risposto. Riprova.");
      } else if (data?.error) {
        setMessage(data.error);
      } else {
        success?.(data);
        await refreshState();
      }
    } catch (error) {
      console.error("game-api request exception", error);
      setMessage("Connessione interrotta durante l'invio. Controlla la rete e riprova.");
    } finally {
      setBusy(false);
    }
  }

  async function submitRoomAction(event: FormEvent) {
    event.preventDefault();
    const name = displayName.trim();
    if (!name) { setMessage("Inserisci il tuo nome."); return; }
    if (mode === "join" && !/^[a-z0-9]{6}$/i.test(roomCode.trim())) { setMessage("Il codice deve contenere 6 caratteri."); return; }
    if (!supabase || busy) return;
    setBusy(true); setMessage("");
    const body = mode === "create"
      ? { action: "create_room", displayName: name, timerSeconds }
      : { action: "join_room", displayName: name, code: roomCode.trim().toUpperCase() };
    const { data, error } = await supabase.functions.invoke("game-api", { body });
    if (error) setMessage(error.message || "Non è stato possibile completare l'operazione.");
    else if (data?.room) {
      setRoom(data.room as GameState["room"]);
      try {
        localStorage.setItem(ROOM_SESSION_KEY, JSON.stringify({ code: data.room.code, displayName: name }));
      } catch (storageError) {
        console.warn("Unable to persist room session", storageError);
      }
    } else setMessage(data?.error ?? "Risposta inattesa dal server.");
    setBusy(false);
  }

  async function leaveRoom() {
    if (!room || !supabase || busy || leaving) return;
    setShowLeaveConfirm(false);
    setLeaving(true);
    setMessage("");
    try {
      const { data, error } = await supabase.functions.invoke("game-api", {
        body: { action: "leave_room", roomId: room.id },
      });
      if (error || data?.error) {
        setMessage(data?.error || error?.message || "Non è stato possibile uscire dalla partita.");
        return;
      }
      try { localStorage.removeItem(ROOM_SESSION_KEY); } catch {}
      setRoom(null);
      setState(null);
      setDisplayName("");
      setRoomCode("");
      setShowEntryForm(false);
      setMessage("");
    } catch (error) {
      console.error("leave room failed", error);
      setMessage("Connessione interrotta. Riprova.");
    } finally {
      setLeaving(false);
    }
  }

  function requestRematch() {
    if (!room || !state?.isHost || state.rematchRequestPending) return;
    void invokeAction({ action: "request_rematch", roomId: room.id });
  }
  async function respondToRematch(accept: boolean) {
    if (!state?.rematchInvite || !supabase || rematchResponding) return;
    setRematchResponding(true);
    setMessage("");
    try {
      const { data, error } = await supabase.functions.invoke("game-api", {
        body: { action: "respond_rematch", requestId: state.rematchInvite.requestId, accept },
      });
      if (error || data?.error) {
        setMessage(data?.error || error?.message || "Non è stato possibile inviare la risposta.");
        return;
      }
      if (accept && data?.room?.id) {
        const nextRoom = data.room as GameState["room"];
        setRoom(nextRoom);
        try { localStorage.setItem(ROOM_SESSION_KEY, JSON.stringify({ code: nextRoom.code, displayName })); } catch {}
        setState(null);
      } else {
        await refreshState();
      }
    } catch (error) {
      console.error("respond to rematch failed", error);
      setMessage("Connessione interrotta. Riprova.");
    } finally {
      setRematchResponding(false);
    }
  }

  function beginWordSelection() {
    if (!room) return;
    void invokeAction({ action: "begin_word_selection", roomId: room.id });
  }
  function reserveEnvelope(envelopeId: string) {
    if (!room) return;
    void invokeAction({ action: "reserve_envelope", roomId: room.id, envelopeId });
  }
  function chooseWord() {
    if (!room || !selectedWord) return;
    void invokeAction({ action: "choose_word", roomId: room.id, wordOptionId: selectedWord });
    setSelectedWord("");
  }
  function startGame() {
    if (!room) return;
    void invokeAction({ action: "start_game", roomId: room.id });
  }
  function submitClue(event: FormEvent) {
    event.preventDefault();
    if (!state?.turn) { setMessage("Non risulta un turno attivo. Attendi l'aggiornamento della partita."); return; }
    const normalizedClue = (value: string) => value.normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!clueText.trim()) { setMessage("Scrivi prima il tuo indizio."); return; }
    if (state.clues.some(clue => normalizedClue(clue.clue_text) === normalizedClue(clueText))) {
      setMessage("Hai già utilizzato questo indizio in questo turno. Prova con un'associazione diversa.");
      return;
    }
    void invokeAction({ action: "submit_clue", turnId: state.turn.id, clueText: clueText.trim() }, () => setClueText(""));
  }
  function submitAnswer(event: FormEvent) {
    event.preventDefault();
    if (!state?.turn) return;
    void invokeAction({ action: "submit_answer", turnId: state.turn.id, answerText }, () => setAnswerText(""));
  }

  const labels: Record<Phase, string> = {
    checking: "Collegamento in corso…", ready: "Connessione sicura attiva",
    missing: "Configurazione Supabase mancante", error: "Accesso non disponibile",
  };
  const isProposer = Boolean(state?.turn && state.turn.proposer_player_id === state.ownPlayerId);
  const proposerName = state?.players.find(p => p.id === state.turn?.proposer_player_id)?.display_name ?? "Proponente";
  const finalStandings = useMemo(() => {
    if (!state) return [];
    const sorted = [...state.players].sort((a,b) => b.score-a.score || a.seat_no-b.seat_no);
    let previousScore: number | null = null;
    let position = 0;
    return sorted.map((player,index) => {
      if (previousScore === null || player.score !== previousScore) position = index + 1;
      previousScore = player.score;
      const bucket = position === 1 ? "first" : position === 2 ? "second" : position === 3 ? "third" : position === sorted.length ? "last" : "middle";
      return { ...player, position, comment: stableComment(player.id, roastComments[bucket]) };
    });
  }, [state?.players]);
  const ownFinalResult = finalStandings.find(player => player.id === state?.ownPlayerId);
  const inviteUrl = typeof window !== "undefined" ? `${window.location.origin}/?room=${encodeURIComponent(room?.code ?? "")}` : "";
  const qrImageUrl = inviteUrl ? `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=12&data=${encodeURIComponent(inviteUrl)}` : "";



  return <main className="page-shell">
    <header className="topbar"><span className="brand-mark" aria-label="Busta antica con sigillo"><svg viewBox="0 0 64 48" role="img" aria-hidden="true"><defs><linearGradient id="parchment" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff0c8"/><stop offset=".52" stopColor="#dfc18a"/><stop offset="1" stopColor="#a77c43"/></linearGradient><linearGradient id="wax" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#254c36"/><stop offset="1" stopColor="#071d13"/></linearGradient></defs><path d="M5 13 29 3q3-1 6 1l24 11-27 28z" fill="#b9955d" stroke="#e8d2a3" strokeWidth="1.2"/><path d="M5 13 32 29 59 15 57 40 7 40z" fill="url(#parchment)" stroke="#d6b77d" strokeWidth="1.2" strokeLinejoin="round"/><path d="m5 13 27 16 27-14-26 25z" fill="#f3dfb5" stroke="#a77e49" strokeWidth="1"/><path d="m12 16 20 12 20-11M12 35l12-8m28 8L40 27" fill="none" stroke="#b18a53" strokeWidth=".8" opacity=".8"/><path d="M18 10q8-6 15-3m-7 6q8-4 15-1" fill="none" stroke="#8f6c3e" strokeWidth=".7" opacity=".65"/><path d="M32 13c-5 0-9 4-9 9 0 7 5 11 10 12 6-2 10-6 10-12 0-5-5-9-11-9z" fill="url(#wax)" stroke="#78906a" strokeWidth="1.5"/><path d="M32 15c-4 0-7 3-7 7 0 5 3 8 7 9 4-1 8-4 8-9 0-4-4-7-8-7z" fill="none" stroke="#3d6445" strokeWidth=".8"/><path d="M29.5 21a2.6 2.6 0 1 1 4.2 2c-1.3 1-2 1.5-2 3M31.8 28.5v.2" fill="none" stroke="#e5c27b" strokeWidth="1.8" strokeLinecap="round"/></svg></span></header>
    {!room ? <section className={showEntryForm ? "hero hero--form" : "hero hero--landing"}>
      {!showEntryForm ? <div className="landing-content">
        <h1>Parola <em>Nascosta</em></h1>
        <div className="eyebrow landing-tagline">GIOCA INSIEME. SCOPRI LA PAROLA.</div>
        <div className="game-mode-choices">
          <button className="game-mode-card" type="button" onClick={()=>{setMode("create");setMessage("");setShowEntryForm(true);}}>
            <span className="game-mode-icon game-mode-icon--classic" aria-hidden="true"><svg viewBox="0 0 48 48" focusable="false"><path d="M24 6.5a12 12 0 0 0-7.5 21.4c1.8 1.5 2.8 3.2 3.1 5.1h8.8c.3-1.9 1.3-3.6 3.1-5.1A12 12 0 0 0 24 6.5Z" fill="#e5c88e" stroke="none"/><path d="M19.8 33h8.4M20.8 36.5h6.4M22 40h4M24 2.8v-1.2M9.3 9.3 7.8 7.8M38.7 9.3l1.5-1.5M6.5 22H4.3M43.7 22h-2.2" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/><path d="M20.7 17.7c.4-2 1.7-3.1 3.4-3.1 1.9 0 3.2 1.2 3.2 2.9 0 1.3-.7 2.1-2 3.1-1.1.8-1.6 1.4-1.6 2.6M23.7 26v.2" fill="none" stroke="#24392f" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
            <span className="game-mode-copy"><strong>Modalità Classica</strong><small>La partita multiplayer tradizionale, ognuno dal proprio dispositivo.</small></span>
            <span className="game-mode-arrow" aria-hidden="true">→</span>
          </button>
          <a className="game-mode-card game-mode-card--party" href="https://parola-nascosta-git-party-demo-russonrnico98-7336.vercel.app/party-demo.html">
            <span className="game-mode-icon game-mode-icon--party" aria-hidden="true"><svg viewBox="0 0 48 48" focusable="false"><defs><linearGradient id="partyCone" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#aa8959"/><stop offset=".55" stop-color="#d0b27e"/><stop offset="1" stop-color="#f0dfb8"/></linearGradient></defs><path d="M7 39 C13 29 22 16 29 8 C34 12 40 19 44 24 C34 30 20 37 7 39Z" fill="url(#partyCone)" fill-opacity=".88" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/><path d="M29 8 C34 12 40 19 44 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M11 36 C18 29 25 19 30 13M9.5 38.2 C14 36.8 18 35.2 21.5 33.5" fill="none" stroke="#f7e9ca" stroke-opacity=".95" stroke-width="1.5" stroke-linecap="round"/><g stroke-linecap="round" stroke-linejoin="round"><path d="M35 14 Q38 8 40 4 M37 16 Q43 12 47 11 M34 11 Q35 6 35 2" fill="none" stroke="#c5a36d" stroke-opacity=".75" stroke-width="1.1"/><path d="m39 3 1.4 2.8 2.8 1.4-2.8 1.4-1.4 2.8-1.4-2.8-2.8-1.4 2.8-1.4Z" fill="#d9c18e" stroke="none"/><path d="m45 9 1.1 2.1 2.1 1.1-2.1 1.1-1.1 2.1-1.1-2.1-2.1-1.1 2.1-1.1Z" fill="#a9b5a0" stroke="none"/><path d="m34 1.5 2.6.8-.8 2.6-2.6-.8Z" fill="#d7a99a" stroke="none"/><path d="m43 2 2.8.8-.8 2.8-2.8-.8Z" fill="#c6a878" stroke="none"/><path d="m46 18 2.2.7-.7 2.2-2.2-.7Z" fill="#d7a99a" stroke="none"/><path d="m30.5 5.5 1.8 1.8-1.8 1.8-1.8-1.8Z" fill="#a9b5a0" stroke="none"/><circle cx="40.5" cy="14" r="1.1" fill="#d7a99a" stroke="none"/><circle cx="47" cy="5.5" r=".9" fill="#d9c18e" stroke="none"/><path d="m37 0 1.5 1.5L37 3l-1.5-1.5Z" fill="#a9b5a0" stroke="none"/></g></svg></span>
            <span className="game-mode-copy"><strong>Modalità Party</strong><small>Un solo schermo condiviso, un conduttore e gli altri giocatori con il telefono.</small><em>Versione dimostrativa</em></span>
            <span className="game-mode-arrow" aria-hidden="true">→</span>
          </a>
        </div>
        <p className="mode-selection-note">Scegli come vuoi giocare.</p>

      </div> : <div className="entry-form-shell"><form onSubmit={submitRoomAction}>
        <button className="back-button" type="button" onClick={()=>{setShowEntryForm(false);setMessage("");}}>← Indietro</button>
        <div className="card-kicker">{mode === "create" ? "NUOVA PARTITA" : "UNISCITI A UNA PARTITA"}</div>
        <h2>{mode === "create" ? "Crea una stanza" : "Entra nella stanza"}</h2>
        <p className="card-description">{mode === "create" ? "Prima di iniziare, scegli il nome con cui ti vedranno gli altri." : "Inserisci il tuo nome e il codice che ti hanno condiviso."}</p>
        <label htmlFor="displayName">Il tuo username</label>
        <input id="displayName" maxLength={24} placeholder="Come ti chiamano gli amici?" value={displayName} onChange={e=>setDisplayName(e.target.value)} disabled={phase !== "ready" || busy}/>
        {mode === "create" ? <>
          <label htmlFor="timerSeconds">Durata per le risposte</label>
          <select id="timerSeconds" value={timerSeconds} onChange={e=>setTimerSeconds(Number(e.target.value))} disabled={phase !== "ready" || busy}>
            {[1,2,3,4,5].map(minutes=><option key={minutes} value={minutes*60}>{minutes} {minutes===1 ? "minuto" : "minuti"}</option>)}
          </select>
          <small className="timer-help">Il conto alla rovescia parte quando si sbloccano le risposte. Gli indizi non hanno limite di tempo.</small>
        </> : <>
          <label htmlFor="roomCode">Codice stanza</label>
          <input id="roomCode" maxLength={6} placeholder="ES. A4K9Q2" value={roomCode} onChange={e=>setRoomCode(e.target.value.toUpperCase())} disabled={phase !== "ready" || busy}/>
        </>}
        <div className={`connection connection--${phase}`}><i/>{labels[phase]}</div>
        {message && <div className="form-message" role="alert">{message}</div>}
        <button className="button" type="submit" disabled={phase !== "ready" || busy}>{busy ? "Attendi…" : mode === "create" ? "Crea stanza" : "Entra nella stanza"} →</button>
        <div className="privacy-note">◇ Parole segrete e risposte restano protette sul server.</div>
      </form></div>}
    </section> : <section className="room-workspace">
      <div className="room-heading">
        <div><div className="eyebrow">STANZA · {room.code}</div><h1>{state?.room.status === "playing" ? "La partita è iniziata" : state?.room.status === "finished" ? "Partita conclusa" : "La tua squadra"}</h1></div>
        <div className="room-heading-actions"><div className="room-code-mini">{room.code}</div><button className="button button-outline leave-room-button" type="button" onClick={()=>setShowLeaveConfirm(true)} disabled={busy||leaving}>{leaving?"Uscita…":"Esci dalla partita"}</button></div>
      </div>
      {message && <div className="form-message workspace-message" role="alert">{message}</div>}
      {state && <div className={state.room.status === "finished" ? "workspace-grid workspace-grid--finished" : "workspace-grid"}>
        {state.room.status !== "finished" && <aside className="sidebar-card">
          <div className="card-kicker">CLASSIFICA</div>
          {state.players.slice().sort((a,b)=>b.score-a.score || a.seat_no-b.seat_no).map((player,index)=>
            <div className="score-row" key={player.id}><span className="rank">{index+1}</span><span>{player.display_name}{player.id===state.ownPlayerId && <small> · TU</small>}</span><strong>{player.score}</strong></div>
          )}
          <div className="sidebar-foot">{state.players.length} giocatori · {Math.round(state.room.timer_seconds/60)} min</div>
        </aside>}
        <div className="stage-card">
          {state.room.status === "lobby" && <>
            <div className="card-kicker">LOBBY · IN ATTESA</div><h2>Invita i tuoi amici</h2>
            <p>Condividi il codice oppure fai inquadrare il QR code: i tuoi amici entreranno direttamente nella schermata di accesso alla stanza.</p>
            <div className="lobby-invite">
              <div className="lobby-invite-code"><div className="room-code">{room.code}</div>
                <button className="button button-narrow" onClick={()=>void navigator.clipboard.writeText(room.code)}>Copia codice</button>
                <button className="button button-narrow button-outline" onClick={()=>void navigator.clipboard.writeText(inviteUrl)}>Copia link d'invito</button>
              </div>
              <div className="room-qr-card"><img src={qrImageUrl} alt={`QR code per entrare nella stanza ${room.code}`} /><span>INQUADRA PER ENTRARE</span></div>
            </div>
            <div className="players-heading">GIOCATORI · {state.players.length}</div>
            <ul className="players-list">{state.players.map(p=><li key={p.id}><span className="player-dot"/>{p.display_name}{p.seat_no===1&&<small>HOST</small>}</li>)}</ul>
            {state.isHost && <button className="button" disabled={busy || state.players.length<2} onClick={beginWordSelection}>Avvia scelta delle parole →</button>}
            {state.players.length<2 && <p className="small-note">Serve almeno un altro giocatore per iniziare.</p>}
          </>}

          {state.room.status === "word_selection" && <>
            <div className="card-kicker">ROUND {state.room.current_round===2?2:1} · SCELTA SEGRETA</div><h2>{state.room.current_round===2?"Nuovo round, nuova busta":"Scelta della busta"}</h2>
            <p className="selection-intro">{state.room.current_round===2?"La prima parola non può essere riutilizzata. Scegli una nuova busta e una nuova parola per il secondo round.":"Le buste vengono scelte una alla volta. Quando ne apri una, resta tua: non potrai cambiarla."}</p>
            <div className={`selection-turn-banner ${state.canReserveEnvelope || state.ownEnvelope ? "selection-turn-banner--mine" : ""} ${state.ownChoice ? "selection-turn-banner--done" : ""}`} aria-live="polite">
              <span className="selection-turn-emblem" aria-hidden="true">{state.ownChoice ? "✦" : "✧"}</span>
              <div className="selection-turn-copy">
                <strong>{state.ownChoice ? "SCELTA COMPLETATA" : state.canReserveEnvelope || state.ownEnvelope ? "È IL TUO MOMENTO!" : "È IL TURNO DI…"}</strong>
                {!state.ownChoice && !state.canReserveEnvelope && !state.ownEnvelope && <span className="selection-turn-name">{state.selectionPlayerName ?? "Un concorrente"}</span>}
                <small>{state.ownChoice ? "La tua parola è al sicuro. Preparati a giocare." : state.canReserveEnvelope ? "Scegli la tua busta." : state.ownEnvelope ? "Ora scegli la parola che vuoi custodire." : "Sta scegliendo la sua busta…"}</small>
              </div>
            </div>
            {state.ownChoice ? <div className="selection-confirmed"><span>✓</span><div><strong>Scelta registrata</strong><small>La tua parola per questo round è custodita in segreto. La scelta è definitiva.</small></div></div> :
              state.ownEnvelope ? <div className="envelope-grid"><div className="envelope-card envelope-card--opened">
                <div className="envelope-art envelope-art--open" aria-hidden="true"><span className="envelope-number">{state.ownEnvelope.code}</span><span className="envelope-flap"/><span className="envelope-pocket"/></div>
                <div className="opened-envelope-copy"><div className="envelope-title envelope-title--own">LA TUA BUSTA · {state.ownEnvelope.code}</div>
                <p>La busta si è aperta. Scegli una delle quattro parole: la scelta è definitiva.</p></div>
                <div className="word-options">{state.ownEnvelope.words.map((word,index)=><button type="button" key={word.id} style={{animationDelay:`${.32+index*.1}s`}} className={selectedWord===word.id?"word-option selected":"word-option"} onClick={()=>setSelectedWord(word.id)}>{word.word}</button>)}</div>
                <button className="button" disabled={!selectedWord||busy} onClick={chooseWord}>Conferma parola</button>
              </div></div> :
                <div className="envelope-grid envelope-grid--gold">{state.envelopes.map((envelope,index)=><button type="button" className="envelope-card envelope-card--closed" style={{animationDelay:`${index*.055}s`}} key={envelope.id} disabled={!envelope.available||!state.canReserveEnvelope||busy} onClick={()=>reserveEnvelope(envelope.id)}>
                  <span className="envelope-art" aria-hidden="true"><span className="envelope-number">{envelope.code}</span><span className="envelope-flap"/><span className="envelope-pocket"/></span>
                  <span className="envelope-status">{envelope.available?"Scegli questa busta":"Già scelta"}</span>
                </button>)}</div>}
            {!state.ownEnvelope && !state.ownChoice && !state.canReserveEnvelope && <p className="small-note">Attendi che il giocatore precedente completi la propria scelta.</p>}
            {state.isHost && state.selectedCount===state.players.length && <button className="button button-secondary" disabled={busy||state.players.length<2} onClick={startGame}>Tutti pronti · Inizia la partita →</button>}
          </>}
          {state.room.status === "playing" && state.turn && <>
            <div className="game-status-line"><div className="card-kicker">ROUND {state.turn.round_no} · TURNO {state.turn.turn_no}</div>{state.turn.status==="guessing" && <div className={`countdown ${remainingSeconds!==null&&remainingSeconds<=30?"countdown--urgent":""} ${remainingSeconds!==null&&remainingSeconds<=10?"countdown--critical":""}`} style={timerUrgencyStyle} aria-live="polite">{remainingSeconds===null?"02:00":`${Math.floor(remainingSeconds/60).toString().padStart(2,"0")}:${(remainingSeconds%60).toString().padStart(2,"0")}`}</div>}</div>
            <h2>{state.turn.status==="guessing"?"I concorrenti stanno dando le risposte":isProposer?"Sei il proponente":`${proposerName} sta dando gli indizi`}</h2>
            {isProposer && state.secretWord && <div className="secret-word"><small>LA TUA PAROLA SEGRETA</small><strong>{state.secretWord}</strong></div>}
            <div className="clue-feed">{state.clues.map((clue,index)=><div className="clue-item" key={clue.id}><span>INDIZIO {index+1}</span><p>{clue.clue_text}</p>{clue.affinity_percent!==null&&<small>Affinità: {clue.affinity_percent}%</small>}</div>)}</div>
            {isProposer && state.turn.status==="clue" && <form className="game-form" onSubmit={submitClue}><label htmlFor="clueText">Scrivi un indizio</label><textarea id="clueText" maxLength={280} value={clueText} onChange={e=>setClueText(e.target.value)} placeholder="Quale indizio può avvicinare gli altri alla parola?" /><button className="button" disabled={busy||!clueText.trim()}>Invia indizio</button><small>Gli indizi restano visibili anche dopo i tentativi errati. Non puoi ripetere un indizio già usato nello stesso turno. Il tentativo si sblocca al 95% di affinità.</small></form>}
            {!isProposer && state.turn.status==="clue" && <div className="waiting-panel">In attesa di un indizio che raggiunga la soglia del 95%…</div>}
            {state.turn.status==="guessing" && (isProposer ? <div className="waiting-panel">Gli altri giocatori stanno inviando le risposte in segreto.</div> :
              state.turn.myAnswerSubmitted ? <div className="selection-confirmed"><span>✓</span><div><strong>Risposta inviata</strong><small>Resterà segreta fino alla rivelazione simultanea.</small></div></div> :
              <form className="game-form" onSubmit={submitAnswer}><label htmlFor="answerText">Qual è la parola?</label><input id="answerText" maxLength={120} value={answerText} onChange={e=>setAnswerText(e.target.value)} placeholder="Scrivi la tua risposta…" /><button className="button" disabled={busy||!answerText.trim()}>Invia risposta segreta</button></form>)}
            {state.previousAnswers && <div className="reveal-panel"><div className="card-kicker">RISPOSTE DEL TENTATIVO PRECEDENTE</div>{state.previousAnswers.answers.map((a,i)=><div className="answer-row" key={i}><span>{a.playerName}</span><strong>{a.answer}</strong><em className={a.correct?"correct":"wrong"}>{a.correct?"CORRETTA":"ERRATA"}</em></div>)}</div>}
            {state.revealed && <div className="reveal-panel">{showTimeoutNotice && state.revealed.timedOut && <div className="timeout-notice" role="status">⏱ TEMPO SCADUTO! Le risposte sono state chiuse.</div>}<div className="card-kicker">ULTIMO TURNO · PAROLA RIVELATA</div><strong className="revealed-word">{state.revealed.word}</strong>{state.revealed.answers.map((a,i)=><div className="answer-row" key={i}><span>{a.playerName}</span><strong>{a.answer}</strong><em className={a.correct?"correct":"wrong"}>{a.correct?"CORRETTA":"ERRATA"}</em></div>)}</div>}
          </>}
          {state.room.status === "finished" && <div className="final-screen">
            <div className="final-heading"><div className="card-kicker">FINE PARTITA · GAME OVER</div><h2>La classifica finale</h2><p>Due round, tante parole… e qualcuno che dovrebbe cambiare hobby.</p></div>
            {ownFinalResult && <section className="personal-result">
              <div className="personal-result-kicker">IL TUO RISULTATO</div>
              <div className="personal-result-main"><strong>#{ownFinalResult.position}</strong><div><b>{ownFinalResult.display_name}</b><span>{ownFinalResult.position === 1 ? "Hai vinto. Non montarti la testa." : ownFinalResult.position === 2 ? "Secondo posto. Brucia." : ownFinalResult.position === 3 ? "Almeno il podio." : "Ecco, parliamone."}</span></div><strong className="personal-score">{ownFinalResult.score}<small> PUNTI</small></strong></div>
              <p className="personal-roast">“{ownFinalResult.comment}”</p>
            </section>}
            <div className="podium-title">IL PODIO</div>
            <div className="podium">{finalStandings.slice(0,3).map((player,index)=><div className={`podium-card podium-card--${index+1} ${player.id===state.ownPlayerId?"is-mine":""}`} key={player.id}>
              <div className="podium-medal">{player.position===1?"♛":player.position===2?"Ⅱ":"Ⅲ"}</div><div className="podium-position">{player.position}° POSTO</div><strong>{player.display_name}</strong><span>{player.score} punti</span>{player.id===state.ownPlayerId&&<small>SEI TU</small>}
            </div>)}</div>
            <div className="full-ranking-title">TUTTA LA CLASSIFICA</div>
            <div className="final-ranking">{finalStandings.map(player=><div className={`final-ranking-row ${player.id===state.ownPlayerId?"is-mine":""}`} key={player.id}>
              <span className="final-rank">{player.position}</span><div className="final-player"><strong>{player.display_name}{player.id===state.ownPlayerId&&<small> · TU</small>}</strong><em>{player.comment}</em></div><strong className="final-score">{player.score}</strong>
            </div>)}</div>
            {state.isHost && <div className="rematch-host-action">
              {state.rematchRequestPending
                ? <div className="rematch-waiting"><span className="rematch-pulse" /> INVITO INVIATO · IN ATTESA DEI GIOCATORI</div>
                : <button className="rematch-request-button" onClick={requestRematch} disabled={busy}>RICHIEDI NUOVA PARTITA <span>→</span></button>}
              <small>La nuova lobby si aprirà quando almeno un giocatore accetterà.</small>
            </div>}
          </div>}
        </div>
      </div>}
      {showLeaveConfirm && <div className="rematch-overlay leave-confirm-overlay" role="dialog" aria-modal="true" aria-labelledby="leave-confirm-title">
        <div className="rematch-dialog leave-confirm-dialog">
          <div className="card-kicker">USCITA DALLA PARTITA</div>
          <h2 id="leave-confirm-title">VUOI USCIRE?</h2>
          <p>Stai per abbandonare la stanza. Non potrai rientrare automaticamente e gli altri giocatori potranno continuare senza di te.</p>
          <div className="rematch-dialog-actions">
            <button className="rematch-accept leave-stay-button" type="button" onClick={()=>setShowLeaveConfirm(false)}>RESTA IN PARTITA</button>
            <button className="rematch-decline leave-confirm-button" type="button" onClick={()=>void leaveRoom()} disabled={leaving}>{leaving?"USCITA…":"ESCI DALLA PARTITA"}</button>
          </div>
        </div>
      </div>}
      {state?.rematchInvite && <div className="rematch-overlay" role="dialog" aria-modal="true" aria-labelledby="rematch-title">
        <div className="rematch-dialog">
          <div className="rematch-seal">✦</div>
          <div className="card-kicker">UNA NUOVA OCCASIONE</div>
          <h2 id="rematch-title">NUOVA SFIDA!</h2>
          <p>Il creatore della stanza vuole organizzare un'altra partita. Ci stai?</p>
          <div className="rematch-dialog-actions">
            <button className="rematch-accept" onClick={() => void respondToRematch(true)} disabled={rematchResponding}>ACCETTO</button>
            <button className="rematch-decline" onClick={() => void respondToRematch(false)} disabled={rematchResponding}>RIFIUTO</button>
          </div>
        </div>
      </div>}
      {!state && <div className="stage-card"><p>Caricamento della lobby…</p></div>}
    </section>}
  </main>;
}