# Parola Nascosta

MVP multiplayer web in React + TypeScript + Vite, collegato al progetto Supabase `Parola-nascosta` (EU West).

## Stato del progetto

### Implementato
- Creazione stanza con codice e timer configurabile da 1 a 5 minuti.
- Accesso tramite codice stanza e autenticazione anonima Supabase.
- Lobby con elenco giocatori e aggiornamento dello stato.
- Selezione delle parole con vincolo di unicità per stanza.
- Avvio partita tramite transazione SQL atomica, due round e turni assegnati ai giocatori.
- Invio degli indizi e risposte private tramite Edge Function.
- Verifica semantica server-side predisposta con soglia applicativa del 95% (richiede la configurazione del provider).
- Rivelazione simultanea delle risposte, assegnazione dei punti e avanzamento dei turni lato database.
- Scadenze dei turni controllate automaticamente da pg_cron ogni 10 secondi.
- Parole segrete e risposte non rivelate isolate dal client; Realtime pubblica solo eventi non sensibili.

### Da completare prima di una partita reale
1. **Catalogo ufficiale:** il database è pronto, ma al momento non contiene parole. Il formato d'importazione è documentato in [docs/WORD_CATALOG.md](docs/WORD_CATALOG.md) e il file modello è [docs/word_catalog_template.csv](docs/word_catalog_template.csv). Non è stato inserito un catalogo inventato.
2. **Provider semantico:** configurare gli Edge Function secrets `SEMANTIC_API_URL` e `SEMANTIC_API_KEY` con un servizio compatibile che restituisca `affinity_percent` oppure `similarity_percent` (numero 0–100).
3. **Collaudo end-to-end:** provare una partita completa con almeno due account/dispositivi dopo aver caricato il catalogo e configurato il provider.
4. **Pubblicazione frontend:** collegare il repository a un hosting web e impostare le variabili pubbliche Supabase.

L'avvio della selezione viene bloccato in modo esplicito finché il catalogo è vuoto, evitando lobby che non possono proseguire.

## Avvio locale

1. Installare Node.js 22 LTS.
2. Eseguire `npm install`.
3. Copiare `.env.example` in `.env.local`.
4. Eseguire `npm run dev`.

## Sicurezza

La chiave privilegiata Supabase resta soltanto nell'ambiente server delle Edge Functions. Non inserirla mai nel frontend o in variabili `VITE_`. Le tabelle con parole segrete e risposte private non sono accessibili direttamente agli utenti anonimi/autenticati.
