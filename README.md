# Portafoglio — web app per iPhone

Tracker di portafoglio e watchlist che si installa sulla schermata Home dell'iPhone **senza Apple ID, senza firma e senza scadenze**. Non è l'app nativa: è la versione web, quindi non ha widget.

## Installazione (una volta sola)

1. Apri `https://riccalaste-ctrl.github.io/portfolio-web/` in **Safari** sull'iPhone.
2. Tocca **Condividi** → **Aggiungi a schermata Home**, con **Apri come web app** attivo.
3. Apri l'icona e incolla la chiave API gratuita di [Twelve Data](https://twelvedata.com/register) (registrazione senza carta).

L'icona sulla Home resta per sempre: non scade dopo 7 giorni, perché non c'è nulla da firmare.

## Cosa fa

- Ricerca titoli, watchlist, acquisti e vendite con costo medio.
- Totale, variazione giornaliera, costo e resa in EUR; conversione USD/EUR con il cambio corrente.
- Se una quotazione o il cambio mancano, il totale è mostrato come non disponibile invece di un valore parziale.
- Cache delle quotazioni di 30 minuti e aggiornamento manuale con ↻.

## Limiti

- Nessun widget e nessun aggiornamento in background: i prezzi si aggiornano quando apri l'app.
- Piano gratuito Twelve Data: 8 richieste al minuto, 800 al giorno. Con molti titoli l'aggiornamento può fermarsi fino al minuto successivo.
- I dati stanno solo su quel dispositivo, in `localStorage`. Nessun account, nessuna sincronizzazione, nessun backup: "Azzera tutti i dati" cancella tutto.
- Prezzi indicativi, possibili ritardi; nessun calcolo fiscale.

## Sviluppo

File statici, nessuna build: `index.html`, `app.js`, `style.css`, `sw.js`, `manifest.webmanifest`. Apri la cartella con un server statico qualsiasi per provarla in locale.
