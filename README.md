# CookingGuide

Il sito si chiama **Mestolo**: https://stebu21.github.io/CookingGuide/

Sito web gratuito per organizzare i pasti: menu della settimana, lista della spesa, ricette guidate con timer,
idee con ciò che c'è in frigo e una guida di cucina consultabile come una chat. Nome, grafica, testi e ricette sono originali.

- **Nessun costo**: niente account, chiavi API, pubblicità o tracciamento. I dati restano nel browser (`localStorage`).
- **Foto del frigo**: TensorFlow.js analizza la foto sul dispositivo. I modelli (COCO-SSD e MobileNet) si scaricano da Google al primo uso.
- **Chef**: cerca nella guida in `chef.js` e tra le ricette; non è una AI.

Sito statico senza compilazione. Per provarlo: `python3 -m http.server` in questa cartella, poi apri `http://localhost:8000`.

| File | Contenuto |
|---|---|
| `data.js` | ingredienti (reparto, calorie, allergeni) e ricette, con dosi per una persona |
| `chef.js` | guida di cucina |
| `app.js` | logica, viste e illustrazioni dei piatti |
| `lib/` | TensorFlow.js e COCO-SSD (Apache 2.0), font Figtree e Gabarito (OFL 1.1) |
