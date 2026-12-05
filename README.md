# Parola Nascosta

MVP multiplayer web in React + TypeScript + Vite, collegato al progetto Supabase `Parola-nascosta` (EU West).

## Stato del progetto

### Implementato
- Creazione stanza con codice e timer configurabile da 1 a 5 minuti.
- Accesso tramite codice stanza e autenticazione anonima Supabase.
- Lobby con elenco giocatori e aggiornamento dello stato.
- Catalogo iniziale di 343 parole comuni italiane, senza nomi propri.
- Generazione casuale delle buste per ogni stanza: una busta per giocatore, quattro parole distinte per busta.
- Scelta sequenziale per ordine di ingresso: il giocatore riserva una busta, vede solo le sue quattro parole e deve sceglierne una. La busta è definitiva e resta assegnata anche dopo una disconnessione.
- Prenotazione e scelta validate atomicamente dal database; nessun altro giocatore può aprire una busta già riservata.
- Avvio partita tramite transazione SQL atomica, due round e turni assegnati ai giocatori.
- Invio degli indizi e risposte private tramite Edge Function.
- Verifica semantica server-side predisposta con soglia applicativa del 95% (richiede la configurazione del provider).
- Rivelazione simultanea delle risposte, assegnazione dei punti e avanzamento dei turni lato database.
- Scadenze dei turni controllate automaticamente da pg_cron ogni 10 secondi.
- Parole segrete e risposte non rivelate isolate dal client; Realtime pubblica solo eventi non sensibili.

### Da completare prima di una partita reale
1. **Ampliamento catalogo:** è già presente un primo pool di 343 parole comuni italiane. Potrà essere ampliato o sostituito con un catalogo editoriale definitivo. Il formato è documentato in [docs/WORD_CATALOG.md](docs/WORD_CATALOG.md).
2. **Provider semantico:** configurare gli Edge Function secrets `SEMANTIC_API_URL` e `SEMANTIC_API_KEY` con un servizio compatibile che restituisca `affinity_percent` oppure `similarity_percent` (numero 0–100).
3. **Collaudo end-to-end:** provare una partita completa con almeno due account/dispositivi dopo aver caricato il catalogo e configurato il provider.
4. **Pubblicazione frontend:** collegare il repository a un hosting web e impostare le variabili pubbliche Supabase.

Il backend crea le buste casuali al momento dell'avvio della selezione, in base al numero effettivo di giocatori.

## Avvio locale

1. Installare Node.js 22 LTS.
2. Eseguire `npm install`.
3. Copiare `.env.example` in `.env.local`.
4. Eseguire `npm run dev`.

## Sicurezza

La chiave privilegiata Supabase resta soltanto nell'ambiente server delle Edge Functions. Non inserirla mai nel frontend o in variabili `VITE_`. Le tabelle con parole segrete e risposte private non sono accessibili direttamente agli utenti anonimi/autenticati.
