# Småland Bossimulator

Een first-person wandelbos van 144 × 144 meter, geïnspireerd op de bossen rond Holmahult. Terrein, bomen en ondergroei worden met een vaste seed opgebouwd.

## Starten

```sh
npm ci
npm run dev
```

Open de localhost-URL die Vite toont. Voor een productiebuild gebruik je `npm run build`. De uitvoer staat in `dist/`.

## Bediening

- Klik op **Begin de wandeling**. Loop met **WASD** of de **pijltjestoetsen** en kijk rond met de muis.
- Houd **Shift** ingedrukt om te rennen. Gebruik **Esc** om te pauzeren en **R** om terug te keren naar het startpunt.
- Gebruik op een aanraakscherm de pijltjes om te lopen en sleep over het beeld om te kijken.
- In **Bosinstellingen** kies je een sfeer of stel je zonhoogte, licht, mist, wind, boomdichtheid, mos, onderbegroeiing en beeldkwaliteit zelf in.

## Opbouw

Three.js rendert het terrein en de vegetatie met WebGL 2. De bodemmateriaalshader mengt aarde, mos en steen op basis van helling, hoogteverschillen rond het pad en lokale kleurvariatie. Bomen, rotsen en planten gebruiken GPU-instancing. Ondergroei wordt per terreinzone getoond en uitgedund op afstand. De bomen aan de bosrand hebben vereenvoudigde geometrie.

De boom- en plantmodellen zijn procedureel. De simulator gebruikt CC0-materiaalkaarten voor kleur, reliëf en ruwheid. [Forest Ground 01](https://polyhaven.com/a/forrest_ground_01), [Pine Bark](https://polyhaven.com/a/pine_bark), [Rock 01](https://polyhaven.com/a/rock_01), [Moss 004](https://ambientcg.com/view?id=Moss004) en [Birch Tree Bark](https://www.texturecan.com/details/221/).
