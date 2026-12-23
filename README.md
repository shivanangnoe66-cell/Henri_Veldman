# Kassa Poeliersbedrijf Veldman

Een volledig **gratis** kassasysteem voor broodjeszaak, café, bakkerij of winkel. Geen abonnement, geen account,
geen externe diensten: alles draait in je eigen browser (en optioneel op een kleine lokale server voor meerdere schermen).

## Starten

**Optie A – alleen deze computer (geen installatie)**
Dubbelklik op `index.html`. Alles werkt, de gegevens staan in je browser.

**Optie B – meerdere apparaten (kassa + keuken + afroepscherm op tablets/tv)**
1. Installeer eenmalig [Node.js](https://nodejs.org) (gratis).
2. Dubbelklik op `start.bat` (of: `node server.js`).
3. Open `http://localhost:8080` op de kassa. De server toont ook de adressen voor andere apparaten in hetzelfde wifi.
   Gegevens staan in `data/state.json` (maak daar regelmatig een kopie van).

Installeren als app: open de kassa in Chrome/Edge en kies "Installeren" (werkt dan ook offline).

## Het scenario: 6 klanten, 6 broodjes kip

1. Elke klant bestelt en betaalt apart op de kassa. **Elke bestelling krijgt een eigen, uniek nummer** (1, 2, 3 … 6) en een
   uniek bonnummer (bijv. `A-261222-0006`). Een nummer wordt nooit dubbel uitgegeven zolang de bestelling nog loopt.
2. Er worden **twee bonnen** geprint met hetzelfde nummer: de **klantbon** (groot nummer, artikelen, btw, streepjescode) en de
   **verkoper-/keukenbon** (zelfde nummer, grote regels, om bij de bestelling te leggen).
3. De keuken ziet bovenaan in één oogopslag: **"6× Broodje kip" (bon 1–6)** en kan ze achter elkaar maken.
4. De verkoper roept af: tik **"Klaar & roep af"** bij nummer 6 (of typ `6` bij "Roep nummer af").
   Op het **afroepscherm** verschijnt groot *"Nummer 6 – Uw bestelling is klaar"* met een beltoon en gesproken stem.
5. De klant ziet zijn/haar nummer 6 op de bon, komt de bestelling ophalen. De verkoper tikt **"Afgehaald"**.

Direct uitproberen: *Back-office → Instellingen → "Demo: 6 klanten"*.

## Extra schermen (knop "Schermen" bovenin)
| Scherm | Adres | Wat het doet |
|---|---|---|
| Afroepscherm | `display.html?view=pickup` | "In bereiding" en "Klaar", groot nummer + geluid bij afroepen |
| Keukenscherm | `display.html?view=kitchen` | Bestellingen en totaal "nog te maken" |
| Klantscherm | `display.html?view=customer` | Toont de lopende bon, totaal en na betaling het nummer |

Geluid: browsers eisen één tik om geluid toe te staan – op het afroepscherm staat daarvoor een gele knop.

## Huisstijl: logo, watermerk, naam, contact en openingstijden
Alles hieronder stelt de eigenaar zelf in via **Back-office → Instellingen** (geen code nodig):

| Kaart | Wat je kunt aanpassen |
|---|---|
| **Winkelgegevens** | Winkelnaam, slogan, naam eigenaar (nu *Henri Veldman*), telefoon (nu *+31 6 20074433*), e-mail, adres, BTW-nummer |
| **Logo & watermerk** | Eigen logo uploaden (app, schermen en bon), apart bon-logo, grootte van het logo op de bon, watermerk uploaden, zichtbaarheid en grootte van het watermerk, "Standaard herstellen" |
| **Openingstijden** | Per dag open/gesloten en van–tot (met "Maandag naar alle dagen kopiëren") |
| **Bon & printen** | Aan/uit per onderdeel op de bon: logo, watermerk, eigenaar, contact, openingstijden; koptekst, voettekst, papierbreedte |

Via **Voorbeeld bon** zie je meteen hoe de klantbon en verkopersbon eruitzien, ook vóór je opslaat.
Het watermerk staat achter *alle* bonnen (klantbon, verkopersbon, dagrapport). Geüploade afbeeldingen worden automatisch
verkleind en in de opslag van de app bewaard; bij een watermerk wordt wit transparant gemaakt.
De standaardafbeeldingen staan in `img/logo.png` en `img/watermark.png`.

> Let op: bestaande, al opgeslagen gegevens behouden hun oude winkelnaam; pas die aan via *Winkelgegevens*.
> Een schone installatie (of **Alles wissen**) start met de Veldman-gegevens.

## Schermformaten (responsive)
Getest op 320 tot 3840 px breed, staand en liggend: kleine en grote telefoons, tablets (iPad mini/Air/Pro), laptop, desktop en tv.
- **Telefoon** (≤720 px of liggend): bon schuift omhoog vanuit een balk onderin, formulieren en keuzelijsten worden volledig breed als paneel onderin, topbalk met alleen iconen en een tabbalk voor Kassa/Bestellingen/Keuken/Back-office.
- **Tablet**: kassa met bon ernaast (smallere bon), grotere tikvlakken, bestelbord in 2-3 kolommen.
- **Desktop/tv**: volledige weergave; afroep-, keuken- en klantscherm schalen mee met de schermhoogte en passen zich aan staande schermen aan.

## Klanten, adres en bestelwijze
- **Klanten** hebben: naam, e-mail, telefoon, adres, stad, provincie, postcode, land, klantencode, notitie en spaarpunten.
  De postcode wordt gecontroleerd (Nederland: 4 cijfers + 2 letters, bv. *1234 AB*); de klantencode moet uniek zijn.
- **Winkeladres** (Instellingen → Winkelgegevens) heeft dezelfde velden en staat zo op de bon.
- **Bestelwijze** (Instellingen → Eetgelegenheden): *Ter plekke nuttigen*, *Afhalen/Meenemen*, *Bezorgen*. Kies in de kassa boven de bon;
  staat op klantbon, verkopersbon, bestelbord en bonnenhistorie. Bij *Bezorgen* is een klant met adres verplicht en komt het adres op de bon.
- **Functies** (Instellingen → Functies): diensten, open bonnen, keukenprinter, klantenscherm, eetgelegenheden,
  lage-voorraadmelding en waarschuwing bij negatieve voorraad zijn los aan/uit te zetten.

## Synchronisatie
Klik bovenin op **Online / Lokaal** (of Instellingen → Synchronisatie): status, laatste synchronisatie, wat nog wacht, aantal verbonden apparaten
en de adressen voor tablet, keukenscherm en afroepscherm. Meerdere apparaten synchroniseren via `start.bat` (zelfde wifi, gratis).
Zonder server blijft alles lokaal in deze browser staan. Een dagelijkse e-mail over lage voorraad is niet mogelijk zonder mailserver; de melding staat in de app.

## Iconen
Alle iconen zijn **Material Icons** (de iconenset van Google, dezelfde die Angular Material in `<mat-icon>` gebruikt), als lokaal
lettertype meegeleverd in `fonts/material-icons.woff2` (Apache-2.0, zie `fonts/MATERIAL-ICONS-LICENSE.txt`). Het werkt dus offline.
Een icoon toevoegen: `UI.icon('naam')`, namen op https://fonts.google.com/icons. De app zelf is géén Angular-applicatie (geen build, geen dependencies).

## Bonnen printen
- Werkt met elke (bon)printer via de printerdialoog van de browser. Papierbreedte 80 mm of 58 mm: *Instellingen → Bon & printen*.
- **Zonder dialoog printen**: start Chrome of Edge met `--kiosk-printing` (maak een snelkoppeling met
  `chrome.exe --kiosk-printing http://localhost:8080`) en zet in de printerinstellingen je bonprinter als standaard.
  Zet daarna "Direct printen na betaling" aan.
- Etiketten met streepjescode (Code 128): *Back-office → Voorraad → Etiketten*.

## Wat zit erin (alles gratis, geen betaalde add-ons)
- **Kassa**: tegels per categorie, zoeken, handscanner, varianten, extra's, opmerking per regel, open bedrag, korting (% of €),
  gesplitst betalen (contant/pin/overig), wisselgeld, parkeren van bonnen, retouren, annuleren, digitale bon (e-mail/delen), werkt offline.
- **Afroepen**: unieke nummers per bestelling, keukenbon + klantbon, statussen nieuw → in bereiding → klaar → afgehaald.
- **Voorraad**: realtime, lage-voorraadmelding, samengestelde artikelen, inkooporders + leveranciers, overboeken tussen winkels, etiketten.
- **Klanten (CRM)** met aankoophistorie, notities en **spaarprogramma** (punten sparen en inwisselen).
- **Medewerkers**: rollen (eigenaar/manager/kassier/keuken), pincode, in-/uitklokken met uren, omzet per medewerker.
- **Kasdienst**: startbedrag, geld erin/eruit, afsluiten met verschil.
- **Rapporten**: omzet, winst, gem. bon, per dag/uur, topartikelen, categorie, betaalmethode, medewerker, btw; export naar CSV; **onbeperkte geschiedenis**.
- **Meerdere winkels**, btw-tarieven, eigen betaalmethoden, back-up/herstel, donker thema, CSV-import van artikelen.

## Beperkingen (eerlijk)
- **Geen geïntegreerde pinbetaling**: er bestaat geen gratis, wereldwijde betaalprovider. Pin wordt als betaalmethode
  geregistreerd; je toetst het bedrag zelf in op je pinautomaat.
- Zonder server staan de gegevens alleen in deze browser (ca. 5 MB ≈ enkele duizenden bonnen). Maak back-ups, of gebruik de server.
- De server heeft **geen inlog**: gebruik hem alleen op een vertrouwd wifi-netwerk. Wijzigingen op meerdere apparaten tegelijk
  worden per onderdeel samengevoegd (bestellingen per bon); bij gelijktijdig bewerken van artikelen wint de laatste opslag.
- Maak bonnen bij voorkeur op één kassa tegelijk (nummering loopt per winkel).
- Alleen Nederlandstalig; stem vereist een Nederlandse stem in de browser/het besturingssysteem.
- E-mailbonnen openen je e-mailprogramma (er wordt niets via een externe dienst verstuurd).
- Er is een Tauri-app voor Windows, macOS en Android (zie hieronder). **Geen Linux, geen iOS.**
- Standaard-eigenaar heeft pincode **1234**; wijzig die bij *Medewerkers* en zet inloggen aan bij *Instellingen → Beveiliging*.

## App voor Windows, macOS en Android (Tauri)
Dezelfde kassa met alle functies, als echte app, gebouwd met [Tauri 2](https://tauri.app) (Rust + de ingebouwde webview van het systeem;
geen Electron, kleine installer). Linux en iOS worden niet gebouwd. De webapp in `www/` wordt automatisch uit dezelfde bestanden
gemaakt (`scripts/build-www.js`), dus de browser-versie en de app blijven altijd gelijk.

Wat anders is in de app:
- **Extra schermen** (afroep, keuken, klant) openen als eigen venster (bijvoorbeeld op een tweede monitor). Op Android opent het scherm in hetzelfde venster; rechtsonder staat een pijl-knop om terug naar de kassa te gaan.
- **Exporteren** (CSV, back-up, bon als tekst) gebruikt het opslaan-venster van het systeem.
- **Bon printen** gebruikt de printerdialoog van het besturingssysteem (op Android via een eigen koppeling met het Android-printsysteem: printer, "Opslaan als PDF" of delen); de e-mailbon opent je standaard mailprogramma.
- **Synchronisatie**: de app draait niet vanaf de server, dus vul bij *Instellingen → Synchronisatie* het **adres van de kassa-server** in
  (bijvoorbeeld `http://192.168.1.10:8080`, te zien in het venster van `start.bat`). Is de server er (nog) niet, dan blijft de app lokaal werken en probeert het elke 15 seconden opnieuw.
  Wijzigingen die offline zijn gemaakt, worden daarna samengevoegd. Zonder server-adres werkt alles gewoon op dat ene apparaat.
- De gegevens staan in de opslag van de app zelf (niet in je browser): maak regelmatig een back-up (*Instellingen → Gegevens & back-up*).

### Bouwen
Eenmalig nodig: [Node.js](https://nodejs.org) en [Rust](https://rustup.rs). Dan, in deze map:
```powershell
npm install
npm run app:dev        # app starten om te testen
npm run app:build      # installers maken (zie hieronder waar ze komen)
```
- **Windows** (getest: gebouwd en gestart op Windows 11; installers staan in `installers/`; te bouwen op Windows, vereist Visual Studio Build Tools met "Desktop development with C++" en WebView2, standaard aanwezig op Windows 11):
  `src-tauri\target\release\bundle\nsis\*.exe` (installer, per gebruiker, zonder beheerdersrechten) en `...\bundle\msi\*.msi`.
- **macOS** (alleen te bouwen op een Mac met Xcode, of met de GitHub Actions-workflow hieronder): `npm run app:build` geeft `.app` en `.dmg` in `src-tauri/target/release/bundle/`.
  Zonder Apple-ontwikkelaarsaccount is de app niet ondertekend: de eerste keer openen via rechtermuisknop → Open.
  Zonder Mac gebruik je de gratis workflow in `.github/workflows/app.yml` (macOS-server van GitHub, gratis voor openbare repositories): hij maakt een universele `.dmg` voor Intel- en Apple-Macs
  en wordt gestart door een tag (`git tag v1.0.0; git push origin v1.0.0`) of via *Actions → Kassa-app bouwen → Run workflow*. De bouw is op GitHub geslaagd, maar de app is nog niet op een echte Mac getest.
  De workflow gebruikt de Intel-macOS-runner van GitHub, omdat de Apple-silicon-runners vaak overbezet zijn; GitHub stopt in 2027 met de Intel-runners.
- **Android** (getest op een Android 14-emulator; gebouwd op Windows; de `.apk` staat in `installers/`, ca. 17 MB voor arm64, armv7 en x86_64). Eenmalig: Android-opdrachtregelprogramma's, `platform-tools`, `platforms;android-37.0`, `build-tools;36.0.0` en `ndk;29.0.14206865`
  (via `sdkmanager`, of Android Studio), de Rust-doelen
  `rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android`, en de omgevingsvariabelen `JAVA_HOME` (JDK 17 of 21), `ANDROID_HOME` en `NDK_HOME`.
  Het Android-project staat al in `src-tauri/gen/android` (aangemaakt met `npm run android:init`). Daarna:
  ```powershell
  npx tauri android build --apk --target aarch64 --target armv7     # release, ca. 11 MB
  ```
  Het resultaat is `...\app\build\outputs\apk\universal\release\app-universal-release-unsigned.apk`; die is nog **niet ondertekend** en dus niet installeerbaar.
  Ondertekenen kan met `zipalign` en `apksigner` uit `build-tools` (de meegeleverde apk is met de standaard debug-sleutel van Android ondertekend: prima om op eigen toestellen te installeren
  — "onbekende bronnen" toestaan — maar niet voor de Play Store; daarvoor maak je een eigen sleutel met `keytool`).
  In de release-app is `usesCleartextTraffic` aangezet (in `gen/android/app/build.gradle.kts`), anders blokkeert Android het http-verkeer naar de kassa-server in je wifi.
  Testen op een telefoon of emulator: `npm run android:dev`. Een emulator maak je met `avdmanager create avd -n kassa_test -k "system-images;android-34;google_apis;x86_64" -d pixel_6`
  (de emulator draait in Windows via de gratis "Windows Hypervisor Platform"). In de emulator is de pc bereikbaar op `10.0.2.2`, bijvoorbeeld `http://10.0.2.2:8080`.

### iPhone en iPad (niet beschikbaar)
Er is geen iOS-app. Tauri kan voor iOS bouwen, maar alleen op een Mac met Xcode (`npm run tauri ios init`, daarna `npm run tauri ios build`), en een echte iPhone of iPad vereist
een Apple-ontwikkelaarsaccount voor de ondertekening. Een bouw op de Intel-macOS-runner van GitHub is mislukt (Xcode kreeg een lege `ARCHS`-instelling) en de Apple-silicon-runners waren niet beschikbaar,
dus de iOS-taak is uit de workflow gehaald. Op iPhone en iPad kun je de kassa wel als webapp gebruiken via de browser (Safari, daarna *Zet op beginscherm*).
Wat al in de code staat voor een eventuele iOS-bouw: `js/platform.js` herkent iOS/iPadOS en `src-tauri/Info.ios.plist` staat http naar de kassa-server toe.
Nog niet gedaan: printen werkt op iOS niet (WKWebView heeft geen `window.print()`; daarvoor is een Swift-koppeling met AirPrint nodig).

## Tests
`node --test test/core.test.js` – test o.a. het 6-klantenscenario, nummering, btw, voorraad, retouren, spaarpunten en rapporten.

## Structuur
`js/core.js` bedrijfslogica (geen DOM) · `js/store.js` opslag + sync · `js/app.js` kassa/bestellingen · `js/backoffice.js` beheer ·
`js/board.js` keuken/afroepen · `js/print.js` bonnen · `js/display.js` extra schermen · `js/platform.js` verschillen browser/app · `server.js` lokale server ·
`src-tauri/` de Tauri-app (Rust) · `scripts/build-www.js` maakt `www/` voor de app.
