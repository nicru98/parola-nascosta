# Parola Nascosta

MVP multiplayer web in React + TypeScript + Vite, collegato al progetto Supabase `Parola-nascosta` in regione EU West.

## Stato attuale
- Frontend: pagina iniziale, creazione stanza, ingresso tramite codice e lobby con aggiornamento realtime della lista giocatori.
- Backend: autenticazione utente anonimo verificata con JWT; Edge Function `game-api` attiva con azioni `create_room` e `join_room`.
- Database: stanze, giocatori, catalogo parole, scelte segrete, turni, indizi, risposte private ed eventi pubblici.
- RLS attiva su tutte le tabelle. `secret_word_choices` e `private_answers` non sono leggibili dal client.
- Realtime pubblica solo gli eventi sicuri della lobby, non le parole segrete o le risposte.
- Accesso anonimo abilitato nel progetto Supabase.

## Avvio locale
1. Installare Node.js LTS.
2. Eseguire `npm install`.
3. Copiare `.env.example` in `.env.local`.
4. Eseguire `npm run dev`.

## Funzionalità ancora da sviluppare
Avvio della partita, selezione delle buste e parole, gestione dei due round, indizi, provider semantico server-side con soglia 95%, risposte simultanee, timer di gioco, scadenze e punteggi. Il catalogo definitivo di buste/parole e il provider semantico non sono ancora specificati e non sono stati inventati.

## Sicurezza
La chiave privilegiata Supabase resta soltanto nell'ambiente server delle Edge Functions. Non inserirla mai nel frontend o in variabili `VITE_`.
