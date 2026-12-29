# Småland Bossimulator

Een first-person wandelbos van 456 × 456 meter, geïnspireerd op de bossen van Småland. Terrein, bomen en ondergroei worden per gebied en met een vaste seed opgebouwd. De helft van de bomen is fijnspar (*Picea abies*), de rest is den en berk. De groeivorm, het blad en de schors van de fijnspar, de grove den en de berken zijn gebaseerd op [ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree) ([MIT](public/licenses/proc-three-tree.txt)).

## Starten

```sh
npm ci
npm run dev
```

Open de localhost-URL die Vite toont. Voor een productiebuild gebruik je `npm run build`. De uitvoer staat in `dist/`.

## Bediening

- Kies **Begin de wandeling** met de muis of gebruik **Tab** en **Enter**. Loop met **WASD** en kijk rond met de **pijltjestoetsen** of de muis. Houd bijvoorbeeld **W** en **→** tegelijk ingedrukt om tijdens het lopen naar rechts te draaien.
- Houd **Shift** ingedrukt om te rennen. Gebruik **Esc** om te pauzeren en **R** om terug te keren naar het startpunt.
- Gebruik op een aanraakscherm de pijltjes om te lopen en sleep over het beeld om te kijken.
- Kies **Golden hour** in **Bosinstellingen** voor laag, warm zonlicht en lange schaduwen. Met **Bekijk zonsondergang** ga je naar de oostoever, met zicht op de zon boven het meer. Met **Wolken** stel je de bewolking in. De zonhoogte en de wind veranderen ook hoe de lucht eruitziet.
- Onder **Zon & lucht** dimt **Direct zonlicht** het licht op het landschap. **Zonnegloed** regelt de helderheid van de zonneschijf. De gloed en lichtbundels rond de zon ontstaan doordat de nevel het zonlicht verstrooit. Meer **Mist** maakt ze sterker. Bij lage beeldkwaliteit zie je geen losse bundels. Met **Donkerte bovenlucht** wordt de lucht sneller donkerder boven de horizon. **Oranje horizon** regelt de sterkte van de warme band bij de horizon.
- **Luchtwaas (turbiditeit)** regelt hoe sterk de atmosfeer zonlicht verstrooit en verzwakt. Een lage stand geeft heldere lucht. Het effect op de kleur van zonlicht is het sterkst als de zon laag staat.
- **Herfst · Golden hour** kleurt de berken en ondergroei, voegt bladstrooisel toe en geeft het meer rustig water. Volg het zijpad naar de oever of kies **Naar het meer** in het startscherm.
- Kies **Heldere nacht** in **Bosinstellingen** voor sterren en volle maan, of **Noorderlicht** voor bewegende lichtgordijnen aan de noordelijke hemel. Tijdens het lopen zet je de zaklamp aan of uit met **F** of met de zaklampknop op het aanraakscherm. Klik nogmaals op de actieve nachtstand om terug te keren naar je vorige lichtinstellingen.
- Bij **Noorderlicht** verschijnen schuifregelaars voor helderheid, dikte van de lichtbanden, verticale stralen, paarse gloed en bewegingssnelheid. Zet de snelheid op 0% om het licht stil te zetten.
- Kies **Lichtende nachtwolken** voor zilverblauwe, geribbelde ijswolken boven de noordelijke horizon in een zomernacht. Kies **Parelmoerwolken** voor parelwitte, lensvormige wolken met zachte kleurranden in de avondschemering, het best te zien in het westen boven het meer. Per wolkensoort stel je helderheid, bewegingssnelheid en het golfpatroon of kleurenspel in.
- Aan de westelijke oever ligt een beloopbare houten steiger. Vier open houten jachttorens staan in de berm of tussen de bomen. Loop recht op de houten ladder af om naar het platform te klimmen. Kies **Naar de jachttorens** op het titelscherm om direct bij een van de vier ladders te beginnen.
- In **Bosinstellingen** kun je ook licht, mist, boomdichtheid, mos, onderbegroeiing en beeldkwaliteit zelf instellen.
- Onder **Kleurfilter** past **Verzadiging** alle kleuren in het 3D-beeld aan. **Vibrance** heeft meer invloed op gedempte kleuren. De neutrale waarden zijn 100% en 0%.

## Avontuur

Kies **Speel het avontuur** voor *Het laatste dwaallicht*. Boswachter Liv is verdwenen en haar lantaarn is gebroken. Vind in drie minuten de drie lichtscherven, ontdek wat er in het bos is gebeurd en breng het licht terug naar de lantaarn bij het startpad.

- De minikaart en de richtingaanwijzer wijzen naar je volgende doel. Loop door een scherf om haar op te rapen en één leven te herstellen.
- Druk op **E** of tik op **Lichtpuls** om wachters dichtbij tijdelijk terug te drijven. Ren met **Shift** of houd **Rennen** ingedrukt op een aanraakscherm. Je sterft als je al je levens verliest of de tijd op is.
- Scherven en verjaagde wachters leveren punten op. Bij winst krijg je bonuspunten voor de resterende tijd en levens. Je hoogste score wordt lokaal opgeslagen.
- Gebruik **Esc** of de pauzeknop om het spel stil te zetten. Vanuit het pauzemenu kun je de laatste herinnering herlezen, verder spelen of terugkeren naar de simulator.

## Bosrun

Kies **Bosrun** om over een eindeloos bospad te rennen. Wissel van baan met **A / D** of **← / →**, spring met de **spatiebalk** en duik met **S** of **↓**. Op een aanraakscherm gebruik je de knoppen in beeld. Gebruik **Esc** of de pauzeknop om te pauzeren.

- Volg het barnsteenspoor om punten te verdienen. Elke drie opeenvolgende stukken verhogen de scorefactor tot maximaal ×5. Als je een stuk mist, begint je reeks opnieuw.
- Elanden en vossen stormen van voren op je af. Herten en wilde zwijnen vallen aan vanaf de berm. Je kunt ook over een vos heen springen.
- In het stormhout blokkeren lage stammen, boomstammen en rotsblokken meerdere banen tegelijk. Kies onder welke stam je door wilt duiken of over welke je wilt springen. Het tempo stijgt onderweg en één botsing beëindigt de run.
- Je beste afstand en hoogste score worden lokaal opgeslagen.

## Asseteditor

Open **Assets** en kies een categorie. Wijzigingen zijn meteen zichtbaar. Bij schuifregelaars voor takken, bladeren en naalden zie je het losse model tijdens het slepen veranderen. Het bos werkt bij zodra je de schuifregelaar loslaat. Met **Bospad** en **Meeroever** wissel je van kijkpunt tijdens het bewerken.

Klik op **Los bekijken** om één model uit de actieve categorie te isoleren. Kies het model linksboven. De vier berkenmodellen zijn ruwe berk, zachte berk, de ingesneden ‘Laciniata’ en Ermanberk. De berkeninstellingen gelden voor alle vier. Sleep of gebruik de pijltjestoetsen om te draaien. Zoom met scroll, pinch of de toetsen **+** en **−**. Gebruik **Blad tonen** om bij bomen tussen het takkenskelet en de volledige boom te wisselen.

In **Takken** bepaal je waar de takkransen op de stam zitten, hoe diep de takken aanhechten en hoeveel de aanhechthoogte varieert. Elke volgende krans draait verder om de stam. Binnen een krans worden de takken gelijk verdeeld of op de ingestelde hoek gezet. Voeg desgewenst hoekvariatie toe. Zet **Natuurlijke helling per soort** op 0% om de helling vanuit de horizontaal rechtstreeks in graden te sturen. Buiging verandert de vorm naar de punt. Voor zijtakken kun je het aantal, de eerste aanhechting, lengte en beide hoeken aanpassen.

In **Blad & naalden** stel je voor sparren, dennen en berken apart de afmetingen en dichtheid in. Hier staan ook windbeweging en herfstbladstrooisel. In **Ondergroei** stel je varens, bosbessenstruiken, gras, mosplukken en riet afzonderlijk af. Gebruik de schuifregelaar of vul de waarde direct in.

Geef de huidige instellingen een naam en klik op **Opslaan**. Via de setkiezer laad je een opgeslagen variant. Om een nieuwe variant te bewaren, gebruik je een nieuwe naam. **Herstel standaard** laadt de oorspronkelijke assets en bewaart je opgeslagen sets in deze browser.

**Exporteer set** downloadt alle assetinstellingen als een JSON-recept. Onder de actieve categorie kun je ook alleen die categorie exporteren. **Importeren** past een set direct toe en voegt die toe aan je sets. Een los categorie-recept past alleen de bijbehorende instellingen aan. Bestaande sets en JSON-recepten blijven bruikbaar. Bij oudere volledige sets krijgen de nieuwe velden de standaardwaarde.

## Opbouw

`src/main.ts` start de simulator en verbindt de modules. `src/world/` bouwt het landschap, `src/vegetation/` beheert begroeiing en modellen en `src/rendering/` verzorgt beeld, licht en weer. De bediening en het avontuur staan in `src/gameplay/`, de asseteditor in `src/assets/` en de interface in `src/ui/`.

Een WebAssembly-kernel in Rust (`kernel/`) berekent de terreinhoogte, zaait ondergroei en grind en kiest welke bomen, planten en stenen in beeld zijn. De gecompileerde versie staat in `src/kernel/`, dus voor een gewone build heb je geen Rust nodig. Na een wijziging in `kernel/src/` bouw je de kernel opnieuw met `npm run build:kernel`.

Three.js rendert het terrein en de vegetatie met WebGL 2. De bodemmateriaalshader mengt grind, aangestampte aarde, naaldstrooisel, mos en steen op basis van afstand tot het pad, helling en bodemvocht. Grind bedekt het loopvlak en gaat aan de randen geleidelijk over in de bosbodem. De hoogtekaart geeft het grind ook reliëf tussen de losse steentjes. Bomen, rotsen en planten gebruiken GPU-instancing. Dicht bij de camera hebben kronen en ondergroei gebogen bladeren, naalden met een doorsnede en afzonderlijke stengels. Op afstand gebruikt de simulator lichtere, getextureerde modellen. De losse assetpreview toont de detailmodellen.

De zon en heldere lucht gebruiken het Hošek–Wilkie-model, zoals toegepast in Zhangs onderzoek naar zonsopkomst en zonsondergang. De RGB-luchtcoëfficiënten en de tabel voor direct zonlicht komen uit versie 1.4a van het model. De zonneschijf wordt bij de horizon afgeplat met de standaardatmosfeerbenadering van Bennett. [Zhang (2015)](https://userpages.cs.umbc.edu/olano/papers/theses/Zhang2015.pdf) · [Hošek–Wilkie, model en broncode](https://cgg.mff.cuni.cz/projects/SkylightModelling/) · [Wyman, Sloan en Shirley, kleurconversie](https://jcgt.org/published/0002/02/01/) · [BSD-licentie](public/licenses/hosek-wilkie.txt).

De wolken zijn volumetrisch: de simulator volgt het zonlicht door een wolkenlaag met echte dikte en verdeelt dat werk over meerdere beelden. De lucht levert ook het omgevingslicht. De simulator legt haar vast als HDR-omgeving en filtert die per ruwheid, zodat licht en reflecties meeveranderen met weer, zonhoogte en nacht. Bij gebalanceerde en hoge kwaliteit volgen omgevingsocclusie, contactschaduwen, lichtbundels door het bladerdak, temporele anti-aliasing, bloom en bewegingsonscherpte. Lage kwaliteit slaat deze stappen over. Bewegingsonscherpte staat uit als het systeem om minder beweging vraagt.

De boom- en plantmodellen zijn procedureel. De simulator gebruikt CC0-materiaalkaarten voor kleur, reliëf en ruwheid. [Forest Ground 01](https://polyhaven.com/a/forrest_ground_01), [Pine Bark](https://polyhaven.com/a/pine_bark), [Rock 01](https://polyhaven.com/a/rock_01), [Gravel Floor 02](https://polyhaven.com/a/gravel_floor_02), [Moss 004](https://ambientcg.com/view?id=Moss004) en [Birch Tree Bark](https://www.texturecan.com/details/221/).

De dierenmodellen voor Bosrun komen van Mint. De simulator gebruikt aangepaste modellen met eigen skeletten en renanimaties. [Bull Moose](https://mint.gg/free-3d-models/bull-moose), [Roe Deer](https://mint.gg/free-3d-models/roe-deer), [Red Fox](https://mint.gg/free-3d-models/red-fox) en [Wild Boar](https://mint.gg/free-3d-models/wild-boar) zijn uitgebracht onder [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

De meegeleverde foto's waren referentie voor de grijze sparrenschors met korstmos, de hangende takken, de beige paddenstoelen in groepjes en de weerspiegelde herfstberken. De kleurkaart [smaland-feather-moss.webp](public/textures/smaland-feather-moss.webp) is met de ingebouwde ImageGen-tool gemaakt op basis van IMG_5470 en wordt gebruikt op de bosbodem, rotsen en stamvoeten.

> Use case: photorealistic-natural. Asset type: seamless square PBR base-color texture for real-time Three.js Swedish forest terrain. Use the reference photo only for the muted yellow-olive feather moss, dark soil and scattered rusty spruce needle colors from its ground. Generate an orthographic straight-down macro swatch of one square metre of densely interlocking Scandinavian feathermoss, with tiny leaf detail, irregular muted olive-green, yellow-green, and deep brown patches, a little thin dark twig litter and occasional tiny tan spruce needles. Fill the frame edge to edge; make all edges tile seamlessly on both axes. Flat diffuse albedo, soft neutral illumination, no cast or directional shadows, no large objects, no tree trunks, no horizon, no perspective, no labels or borders. A natural material scan, avoid saturation.
