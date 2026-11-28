# Småland Bossimulator

Een first-person wandelbos van 456 × 456 meter, geïnspireerd op de bossen rond Holmahult. Terrein, bomen en ondergroei worden per gebied en met een vaste seed opgebouwd.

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
- Kies **Golden hour** in **Bosinstellingen** voor laag, warm zonlicht en lange schaduwen. Met **Bekijk zonsondergang** ga je naar de oostoever, met zicht op de zon boven het meer. Met **Wolken** stel je de bewolking in. De zonhoogte en de wind veranderen ook hoe de lucht eruitziet.
- **Herfst · Golden hour** kleurt de berken en ondergroei, voegt bladstrooisel toe en geeft het meer rustig water. Volg het zijpad naar de oever of kies **Naar het meer** in het startscherm.
- Aan de westelijke oever ligt een beloopbare houten steiger. Zijpaden leiden naar vier houten uitkijktorens die je via hun trappen kunt beklimmen. Het eerste zijpad naar een toren ligt rechts van het startpunt, op de route naar het meer.
- In **Bosinstellingen** kun je ook licht, mist, boomdichtheid, mos, onderbegroeiing en beeldkwaliteit zelf instellen.
- Onder **Kleurfilter** past **Verzadiging** alle kleuren in het 3D-beeld aan. **Vibrance** heeft meer invloed op gedempte kleuren. De neutrale waarden zijn 100% en 0%.

## Asseteditor

Open **Assets** en kies een categorie. Elke wijziging verschijnt direct in de simulator. Met **Bospad** en **Meeroever** wissel je van kijkpunt tijdens het bewerken.

In **Takken** bewerk je de lengte, dikte en hoek en het aantal takkransen en takken per krans. In **Blad & naalden** stel je voor sparren, dennen en berken apart de afmetingen en dichtheid in. Hier staan ook windbeweging en herfstbladstrooisel. In **Ondergroei** stel je varens, bosbessenstruiken, gras, mosplukken en riet afzonderlijk af. Gebruik de schuifregelaar of vul de waarde direct in.

Geef de huidige instellingen een naam en klik op **Opslaan**. Via de setkiezer laad je een opgeslagen variant. Om een nieuwe variant te bewaren, gebruik je een nieuwe naam. **Herstel standaard** laadt de oorspronkelijke assets en bewaart je opgeslagen sets in deze browser.

**Exporteer set** downloadt alle assetinstellingen als een JSON-recept. Onder de actieve categorie kun je ook alleen die categorie exporteren. **Importeren** past een set direct toe en voegt die toe aan je sets. Een los categorie-recept past alleen de bijbehorende instellingen aan. Bestaande sets en JSON-recepten blijven bruikbaar. Nieuwe velden krijgen daarbij de standaardwaarde.

## Opbouw

Three.js rendert het terrein en de vegetatie met WebGL 2. De bodemmateriaalshader mengt aarde, mos en steen op basis van helling, hoogteverschillen rond het pad en lokale kleurvariatie. Bomen, rotsen en planten gebruiken GPU-instancing. Ondergroei wordt per terreinzone getoond en uitgedund op afstand. De bomen aan de bosrand hebben vereenvoudigde geometrie.

De boom- en plantmodellen zijn procedureel. De simulator gebruikt CC0-materiaalkaarten voor kleur, reliëf en ruwheid. [Forest Ground 01](https://polyhaven.com/a/forrest_ground_01), [Pine Bark](https://polyhaven.com/a/pine_bark), [Rock 01](https://polyhaven.com/a/rock_01), [Moss 004](https://ambientcg.com/view?id=Moss004) en [Birch Tree Bark](https://www.texturecan.com/details/221/).

De meegeleverde foto's waren referentie voor de grijze sparrenschors met korstmos, de hangende takken, de beige paddenstoelen in groepjes en de weerspiegelde herfstberken. De kleurkaart [smaland-feather-moss.webp](public/textures/smaland-feather-moss.webp) is met de ingebouwde ImageGen-tool gemaakt op basis van IMG_5470 en wordt gebruikt op de bosbodem, rotsen en stamvoeten.

> Use case: photorealistic-natural. Asset type: seamless square PBR base-color texture for real-time Three.js Swedish forest terrain. Use the reference photo only for the muted yellow-olive feather moss, dark soil and scattered rusty spruce needle colors from its ground. Generate an orthographic straight-down macro swatch of one square metre of densely interlocking Scandinavian feathermoss, with tiny leaf detail, irregular muted olive-green, yellow-green, and deep brown patches, a little thin dark twig litter and occasional tiny tan spruce needles. Fill the frame edge to edge; make all edges tile seamlessly on both axes. Flat diffuse albedo, soft neutral illumination, no cast or directional shadows, no large objects, no tree trunks, no horizon, no perspective, no labels or borders. A natural material scan, avoid saturation.
