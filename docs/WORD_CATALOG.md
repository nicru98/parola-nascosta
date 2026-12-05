# Catalogo delle parole

Il progetto include un pool iniziale di **343 parole comuni italiane**, senza nomi propri di persone, luoghi o marchi. Le parole sono mescolate e distribuite casualmente a ogni nuova stanza: non esistono pacchetti di buste precomposti.

## Regole di generazione
- Viene creata una busta per ogni giocatore presente nella stanza quando l'host avvia la selezione.
- Ogni busta contiene quattro parole diverse, estratte senza ripetizione dal pool.
- Le parole mostrate sono specifiche della busta riservata al giocatore.
- Le parole assegnate a una stanza non vengono riutilizzate in un'altra busta della stessa partita.
- L'elenco iniziale può essere ampliato o corretto nel tempo.

## Formato per ampliare il catalogo

Usare un file CSV UTF-8 con intestazione:

```csv
word
```

Le nuove voci devono essere parole comuni, non nomi propri. Evitare duplicati e varianti ortografiche della stessa parola.

Il catalogo è conservato in `public.word_options` con `envelope_code='POOL'`. Il backend assegna le parole alle buste di gioco al momento dell'avvio della selezione.

## Regola di scelta
La selezione avviene in ordine di ingresso nella stanza. Ogni giocatore:
1. aspetta il proprio turno;
2. seleziona una busta ancora disponibile;
3. vede le quattro parole contenute;
4. sceglie una parola e conferma.

Dal momento in cui la busta viene selezionata, non può essere cambiata né liberata. La prenotazione è persistente anche se il giocatore si disconnette e riprende quando rientra.
