# Catalogo ufficiale delle parole

Il database di Parola Nascosta è pronto a importare il catalogo, ma non contiene ancora parole. Per non alterare le regole del gioco, non è stato creato un elenco arbitrario.

## Formato CSV

Usare un file UTF-8 con intestazione:

```csv
envelope_code,word
```

Ogni riga rappresenta una parola selezionabile all'interno di una busta. Esempio puramente illustrativo di formato (non è un catalogo di gioco):

```csv
BUSTA_01,parola_di_esempio
BUSTA_01,altra_parola_di_esempio
BUSTA_02,terza_parola_di_esempio
```

## Regole
- `envelope_code`: codice stabile della busta, non vuoto.
- `word`: singola parola o espressione esattamente come deve apparire ai giocatori.
- Non duplicare la stessa parola normalizzata nella stessa busta.
- La stessa parola normalizzata non dovrebbe comparire in buste diverse se il regolamento vieta di riutilizzarla nella stessa partita.
- Non inserire righe di intestazione ripetute.
- Le parole vengono normalizzate dal backend per confronti e unicità; la grafia originale resta quella mostrata nel gioco.

## Importazione

Quando il catalogo definitivo è disponibile, può essere importato nella tabella `public.word_options`:
- `envelope_code`: valore CSV.
- `word`: valore CSV.
- `normalized_word`: forma normalizzata (minuscole, senza segni diacritici e caratteri non alfanumerici).
- `active`: `true`.

L'importazione deve essere eseguita una sola volta e verificata prima di aprire le stanze di gioco. Non usare dati dimostrativi nell'ambiente reale.
