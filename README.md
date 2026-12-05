# Parola Nascosta

MVP web multiplayer in React + TypeScript + Vite, con backend Supabase.

## Backend collegato
- Progetto Supabase: `Parola-nascosta` (regione EU West).
- Schema database iniziale creato e verificato.
- RLS attiva su tutte le tabelle.
- Funzione Edge `game-api` distribuita con verifica JWT attiva.
- Accesso anonimo previsto dal frontend: deve essere abilitato in Supabase Auth prima di provare l'app.
- Il client usa esclusivamente una publishable key; la chiave privilegiata resta sul server.

## Avvio locale
1. Node.js LTS.
2. `npm install`
3. Copiare `.env.example` in `.env.local`.
4. Inserire URL e publishable key Supabase.
5. `npm run dev`

## Variabili
```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

## Stato funzionale reale
- Frontend: pagina iniziale e creazione stanza.
- Backend: autenticazione JWT e azione `create_room`.
- Database: rooms, giocatori, catalogo parole, turni, indizi, risposte private ed eventi pubblici.
- Non ancora implementati: join stanza, catalogo definitivo, scelta parole, turnazione, indizi, provider semantico server-side con soglia 95%, risposte simultanee, timer automatico e punteggi.
- Il catalogo definitivo di buste/parole e il provider semantico non sono specificati: non sono stati inventati.

## Sicurezza
Le tabelle `secret_word_choices` e `private_answers` non sono leggibili dai client e non vanno aggiunte alla pubblicazione Realtime. Solo `room_events` è nel feed realtime pubblico. Tutte le scritture passano dal backend.
