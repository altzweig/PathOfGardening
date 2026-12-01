# PathOfGardening – Design-Entscheidungen

Zahlen stehen ausschließlich in `balancing.yaml`. Hier stehen die Regeln und das „Warum“.

## Grundsätze
- **Keine Erklärtexte im Spiel.** Mechaniken, Steuerung, Upgrades werden nicht erklärt. Spieler entdecken selbst. Später kommt ein Tutorial für die zentralen Mechaniken.
- **Steuerung** steht nur auf der Seite *Optionen → Steuerung* (bzw. *Pause → Steuerung*): visuell, getrennt für PC und Mobil, groß genug für das jeweilige Gerät.
- **Level-up-Karten:** Bild + Titel + höchstens 2 Zeilen, Zahlen mit Icons statt Sätzen. Es darf spannend bleiben. Ausnahme (16.11.2026): Upgrade-Karten bekommen darunter eine knappe Erklärzeile, meist ein Wort (`names.hints`).
- Arbeitstitel: **PathOfGardening** (früher „Beerenwacht“).

## Steuerung
- **PC:** WASD laufen, Maus zielen, linke Maustaste = aktive Waffe (halten = Dauerfeuer), Leertaste = nächste verfügbare Waffe, Esc = Pause.
  - Reihenfolge Harke → Spargel-Armbrust → Schrotflinte → Kohlbombe. Leertaste springt nur auf Waffen, die gerade *bereit* sind.
  - Wird die aktive Waffe leer, wechselt das Spiel automatisch zur nächsten bereiten Nicht-Harke-Waffe, sonst zur Harke.
  - Die aktive Waffe ist unten rechts hervorgehoben.
- **Mobil:** linker Daumen irgendwo links = laufen. Rechts wischen = Harke zielen. Jede Waffe ist ein eigener Joystick: tippen = automatisch zielen, halten + ziehen = zielen und feuern.

## Optik
- Das Spiel ist insgesamt dunkel. Am Rand ist es komplett schwarz, nur Silhouetten von Büschen und Bäumen.
- Auf den Büschen am Rand sitzen kleine Augenpaare (2–3 pro Busch, alle gleich groß ±10 %, dunkelblau bis lila). Sie leuchten selbst, beleuchten aber nichts und haben keinen Bloom. Beim Blinzeln klappen Lider schnell runter und hoch. Kurz vor einem Stoß füllen sich die Büsche in dieser Richtung mit Augen (`waves.warnTime`).
- Früchte am Busch leuchten nicht, nur Früchte, die herumliegen. Geschosse leuchten deutlich stärker.
- Harken-Animation und Trefferfläche sind identisch: ein Rechteck vor dem Spieler (Länge `rake.range`, Breite `rake.width`). Kein Marker: Nur die Kratzspuren der Zinken zeigen, wo geharkt wurde. Der Harkenkopf ist genau so breit wie die Spur, mit einer Zinke pro Kratzer im festen Abstand (7,5 cm). Beim Breite-Upgrade kommen Zinken und Kratzer dazu, nichts wird verzerrt. Die Kratzer sind leicht wellig und an Anfang und Ende ausgefranst. Jeder Zug läuft gleich ab (siehe „Harkenzug: Zug und Stoß“, 17.11.2026).
- Jeder Harkentreffer: Comic-Punch-Stern pro getroffenem Gegner + Punch-Sound pro Ziel (leicht versetzt), damit man hört und sieht, wie viele getroffen wurden.

## Gegner
- Kommen in **Stößen** mit kurzen zufälligen Abständen, pro Stoß aus mehreren Richtungen. Mit der Zeit mehr Gegner pro Stoß und mehr Richtungen.
- Stand der offenen Fragen aus dem Prototyp: Munition pro Schuss 1 Spargel / 6 Preiselbeeren / 1 Kohl, Verschmelzen 10 → 1 für alle Früchte, Kröte 10 HP, Panda flieht mit 5 Früchten, Mini-Kohl max. 5.

## Felder und Bauen (15.11.2026)
- Felder sind flach, 3 m groß (Ecke zu Ecke) und liegen lückenlos im Hex-Raster. Kein Collider: Spieler und Gegner laufen drüber, Früchte sammelt man im Vorbeilaufen. Gegner greifen ein Feld an, indem sie draufgehen.
- Wer mit seinem Mittelpunkt auf einem Feld steht, heilt es (1 HP/s).
- Feld-Karten gibt es für alle Typen und beliebig oft. Nach der Wahl öffnet sich eine Bauansicht von oben, in der man das Feld auf einen Platz setzt: freier Platz = neues Feld, anderer Typ = überbauen, gleicher Typ = Seltenheit hochleveln (1, 2, 3, 4 Felder bis Ungewöhnlich, Selten, Episch, Legendär).
- Seltenheit: Produktion x1,5 je Stufe (multiplikativ) und +10 % für jedes angrenzende Feld je Stufe (additiv). Annahme: Der Nachbarbonus wächst mit jeder Seltenheitsstufe des Feldes, nicht nur einmal.
- Bauansicht: Farbe des Platzes zeigt das Ergebnis (weiß frei, gold hochleveln, rot überbauen), Punkte zeigen den Fortschritt zur nächsten Seltenheit. Rand eines Feldes = Seltenheitsfarbe (grau, grün, blau, lila, orange).
- Nach einer Feld-Karte gibt es 5 Level-ups lang keine Feld-Karten. Schon genommene Karten kommen etwas häufiger (+25 % Gewicht je Mal).

## Kohlbombe (15.11.2026)
- Keine Betäubung mehr. Nach der Explosion bleibt eine Giftlache: 3 s, 2 Ticks/s, je Tick 10 % des Kohlschadens (gesamt 60 %), Gegner darin 35 % langsamer.
- Annahme: Die Wunschangabe „10 % pro Sekunde, insgesamt 60 %“ passt nur mit 10 % pro Tick zusammen, deshalb pro Tick.

## Kohlbombe als Aufladewurf (17.11.2026, ersetzt die Giftlache)
- Gedrückthalten lädt eine Leiste über dem Spieler auf, beim Loslassen fliegt der Kohl. Wurfweite linear von 1,5 m (nur Antippen) bis 8 m (volle Ladung nach 1 s). Der Zielkreis wandert beim Aufladen mit nach außen. PC: Maustaste halten. Handy: Kohl-Knopf halten und mit dem Daumen zielen, Antippen wirft sofort die kürzeste Weite.
- Explosion sofort beim Aufkommen (kein Zünder mehr). Radius 1,5 → 1,9 m (Fläche ×1,6, gelesen als Fläche, nicht als Radius).
- Keine Lache mehr. Getroffene Gegner sind 2 s **vergiftet**: alle 0,4 s 10 % des Explosionsschadens (5 Ticks = 50 %), 40 % langsamer. Ein neuer Treffer setzt die Dauer zurück, es gilt der stärkere Tick. Vergiftete Gegner schimmern grün mit aufsteigenden Bläschen.
- Abklingzeit startet beim Wurf, Aufladen beginnt erst, wenn sie abgelaufen ist. Waffenwechsel während des Aufladens wirft sofort, beim Tod geht der Wurf verloren.
- Mini-Kohl explodiert ebenfalls beim Aufkommen und vergiftet auch.
- Kombiwaffen mit Kohl als Hauptwaffe (Coleateral Bomb, Cabboomberry, Kimchi) werfen genauso mit Aufladen, `throwDistance` ist jetzt die Weite bei voller Ladung (8 m statt fest 3 / 1,5 / 3 m). Ihre Zünder laufen weiter wie bisher nach dem Aufkommen.
- Cabboomberry: statt Giftlache vergiftet die Explosion (wie Kohl), Radius 1,9 m. Mini-Kohl aus dem Rocabblauncher vergiften auch. Kimchis brennende Lache bleibt (Chili, kein Gift). Coleateral Bomb vergiftet nicht (hatte auch keine Lache).
- Werte: `skills.cab.chargeTime`, `throwMin`, `throwMax`, `poisonDuration`, `poisonTick`, `poisonTickDamage`, `poisonSlow`.

## Koop (bis 4 Spieler)
- Technik: WebRTC über **PeerJS**. Funktioniert von GitHub Pages aus, weil der öffentliche PeerJS-Server nur den Verbindungsaufbau vermittelt. Der Host rechnet das Spiel, die anderen schicken nur Eingaben und bekommen Zustände zurück.
- Ablauf: *Koop → Spiel erstellen* zeigt einen 5-stelligen Code. Die anderen geben ihn bei *Beitreten* ein.
- Gemeinsam: Stufe/XP, Felder, Doppelernte. Pro Spieler: Waffen, Upgrades, Munition (wer einsammelt, bekommt sie).
- Level-up pausiert für alle; es geht weiter, wenn alle gewählt haben.
- **Skalierung** (Faktor = Spielerzahl ^ Exponent, alles in `coop`):
  - benötigte XP × n
  - Gegner pro Stoß × √n, Gegner-HP × √n → Gesamt-HP der Gegner × n
  - Blaubeer-Menge × √n, XP pro Blaubeere × √n → XP-Einkommen × n, also gleiches Level-Tempo wie solo
  - Gegnerschaden bleibt gleich (Exponent 0)

## Sounds (15.11.2026)
- Zuordnung Ereignis → Clip, Lautstärke, Tonhöhen-Streuung und Mindestabstand in `sounds.yaml` (wird wie `balancing.yaml` beim Start gelesen).
- Rohdateien liegen in `sfx/` nach Zweck sortiert (`animals`, `plants`, `ambient`, `ui`, `collect`, `effects`), Ungenutztes in `sfx/unused/`. Geschnittene Clips (mono, 16 bit) liegen in `public/audio/`. Geschnitten wird mit `tools/sfx-tool.js` im Dev-Server.
- Pro Tier und Aktion bis zu 3 Varianten, nie zweimal derselbe Clip hintereinander, dazu zufällige Tonhöhe. Aktionen: neue Welle, Nahrung nehmen, weglaufen, angreifen, Pflanze angreifen, Anlauf (Schaf), sterben.
- Tierlaute sind kurze Einzel-Laute (ein Peak, 0,2–0,3 s), weich gefiltert und eher leise. Der Panda nutzt die Waschbär-Laute etwas höher. Das Waschbär-Fauchen ist kurz und gedämpft.
- Sounds sind räumlich: leiser mit Abstand zum eigenen Spieler, links/rechts verteilt. Wellen-Rufe kommen vom Rand, an dem die Welle startet.
- Pflanzen klingen je Art verschieden: Blaubeere/Preiselbeere = Pflück-Knipsen (Preiselbeere höher), Spargel = dumpf-holziges Klopfen, Kohl = knackiges Blätter-Rupfen.
- Ambiente: Grillen-Teppich, leises Fackelknistern, ab und zu Krähe/Eule aus dem Wald.
- UI: Klick (Menü-Knöpfe), Blubb beim Überfahren einer Karte, Glas-Bestätigung beim Wählen/Setzen, eigener Level-up- und Seltenheits-Sound, kurzer Ton bei „Waffe bereit“ und beim Waffenwechsel, Glocke bei Spielende.
- Einsammeln: Blaubeeren = kleines Bloop, das bei schnellem Einsammeln jeweils einen Halbton höher klingt; Munition = Mund-Plopp; große Früchte = Pop; Verschmelzen = Korken. Die Kohl-Giftlache blubbert.
- Das Kröten-Quaken aus dem Hintergrund ist leise und kommt nur etwa 2–3× pro Minute, zufällig verzögert. Einsammel-Geräusche sind leise, tiefer gestimmt und dumpf gefiltert. Grillen sind leiser.
- Nicht verwendet (`sfx/unused/`): Tag-Vögel (passen nicht zur Nacht), Panda-Rufe (Panda nutzt Waschbär-Laute), Brumm-Drone, einzelner Mund-Plopp, zweiter UI-Klick mit langem Nachhall, langer Skill-Upgrade-Jingle (zu lang neben dem Level-up-Sound).
- Selbst erzeugt (keine passenden Aufnahmen): Spieler getroffen, Spieler stirbt, Wiederbelebung, Feld welkt, Rammstoß-Anteil, Zungen-Schnalzen.

## Licht und Atmosphäre (15.11.2026)
- Mehr Bloom, leicht kühles Mondlicht, der Garten etwas heller als der Rest.
- An jeder Ecke eines Feldes steht eine kleine Fackel (geteilte Ecken bekommen eine), die nur wenig Licht auf den Boden wirft.
- Hinter den Büschen ziehen Nebelschwaden.
- Augenpaare: siehe Optik oben (kleine dunkelblaue bis lila Paare auf den Büschen, Lider blinzeln).
- Herumliegende Blaubeeren glühen stärker und pulsieren schneller, je näher das Team am nächsten Level-up ist.
- Mausrad: zoomen (PC).

## Beackern und Feldrand (15.11.2026)
- Harken wie ein Mensch (16.11.2026, ersetzt Kegel und „Feld unter sich“): Der Spieler legt die Harke `rake.range` m vor sich ab und zieht sie bis zu sich zurück. Die Fläche ist ein Rechteck (Länge `rake.range`, Breite `rake.width`). Jeder Zug trifft alle Gegner im Rechteck (Schaden wie bisher) und beackert gleichzeitig alle Felder, die das Rechteck überdeckt. Upgrades: Breite (`upgrades.rakeWidth`, +20 cm, ersetzt Kegel) und Reichweite (`upgrades.rakeRange`, +20 cm Länge).
- Droprate 16.11.2026: alle Erntezeiten verdoppelt (halbe normale Produktion), `fields.tillStroke` von 1 auf 6 (Harken-Ertrag ×3).
- Droprate 17.11.2026: Ertrag aller Felder außer Blaubeeren −60 % (Erntezeiten ×2,5, Menge pro Ernte bleibt). Weil Harken die Erntezeit vorschiebt, sinkt auch der Harken-Ertrag dieser Felder um 60 %.
- Ertrag durch Harken: Jedes Feld unter dem Rechteck schiebt seine Ernte um `fields.tillStroke` s × (überdeckte Fläche / Fläche der Grundharke) vor. Grundharke ganz auf einem Feld → Ernte alle (Erntezeit × Harken-Abklingzeit) s. Breitere/längere Harke und mehr Tempo = mehr Ertrag; ein Zug über zwei Felder teilt sich anteilig auf. Jedes Feld ist intern in 6 Dreiecke geteilt (Mitte + 2 Ecken, nicht sichtbar), in jedem steht eine Pflanze. Die Fläche wird pro Dreieck exakt berechnet (Dreieck am Rechteck abgeschnitten, wenige µs pro Zug für alle Felder). Nur die Pflanzen der geharkten Dreiecke wackeln, verlieren Blätter und lassen den Ertrag fallen (anteilig zur Fläche). Ertrag fällt aus den Büschen, die normale Produktion am Rand läuft parallel.
- Feedback pro Harkenzug: Feld leuchtet kurz hell auf, die Büsche werden durchgekämmt (rütteln, wippen), Blätter wirbeln hoch. Dazu prozedurales Gebüsch-Rascheln.
- Ein beackertes Feld wackelt leicht und sein Rand leuchtet heller, 1 s nach jedem Zug (`fields.tillDuration`). Die Spieler-Heilung beim Beackern läuft nur über das Feld, das der Zug am meisten überdeckt hat.
- Der Feldrand ist ein Ladebalken: Ein dezent leuchtender Impuls läuft im Uhrzeigersinn um das Feld, jede der 6 Kanten ist eine Ernte. Kommt der Impuls an einer Ecke an, fällt dort der Ertrag (`fruit.cornerScatter`). Die Geschwindigkeit folgt der Produktionszeit inklusive Seltenheit, Nachbarbonus und Beackern.

## Waffen und Gegner (15.11.2026, Runde 2)
- Schrotflinte: Beeren gleichmäßig im 50°-Fächer, alle 10° eine (6 Beeren), doppelt so schnell. Offen: was „12 Schuss“ meint.
- Spargelgewehr: Geschoss 3× breiter (30 cm Trefferbreite), doppelte Feuerrate. Spargel- und Preiselbeerfelder werfen pro Ernte 3 Früchte (3× Ertrag).
- Eine Waffe feuert, solange Munition für einen Schuss da ist. Bei 0 wechselt das Spiel sofort zur nächsten bereiten Waffe (sonst Harke). Geschosse, die schon fliegen, treffen weiterhin.
- Neue Upgrades für die Harke (Reichweite, Schaden, Rückstoß, je 10×), Spargel-Geschossgröße (5×), Durchbohr-Schaden +10 % (5×, bis 100 %), Feldpflege (Beackern heilt).
- Annahme Feldpflege: „heilen beim Beackern um 1/s mit Chance von +20 %“ ist umgesetzt als +1 HP/s je Stufe mit 20 % höherem Ziehgewicht der Karte. Bitte bestätigen.
- Doppelte Gegnermenge (Stoßgröße Start/Zuwachs/Max, Obergrenze gleichzeitig). HP dafür auf etwa 60 % gesenkt (Waschbär 7, Panda 11, Kröte 6, Schaf 3 + Schild 6). Gesamt-HP pro Stoß also etwa 1,2×.
- Büsche stehen näher an den Feldern (13–15 m), Gegner kommen bei 15,5 m aus ihnen heraus (`waves.spawnRadius`).
- Sounds: Beackern = echter Harken-Sound. Ein Waschbär, der mit Beute flieht, lacht keckernd (doppelt so schnell und höher), alle 2,5–4 s. Der Panda tut das etwas höher.

## Leben und Munition anzeigen (15.11.2026)
- Leben zeigen nur der Lebensbalken im HUD und die Balken über den Mitspielern (der Hut ist seit dem Charakter-Editor reine Deko, Basti 16.11.2026).
- Unter 5 % Leben glühen die Bildschirmränder dauerhaft rot, bis wieder Leben da ist oder man nach dem Tod voll geheilt wird. Die Mitte bleibt frei, damit es beim Spielen nicht stört. Schwelle und Stärke unter `hud.hat` (`vignetteBelow`, `vignetteStrength`).
- Munition der aktiven Waffe schwebt über dem Kopf: nach einem Waffenwechsel 1,5 s sichtbar, dann sanft weg. Sobald nur noch etwa 3 s Dauerfeuer übrig sind (Munition ÷ Kosten × Abklingzeit), erscheint sie 1 s lang (rötlich). Lädt man nach über die Schwelle, warnt sie beim nächsten Mal wieder. Werte unter `hud.ammo`.

## Kartenregeln und Balancing (15.11.2026, Runde 3)
- Pro Level-up 3 Karten: immer 1 Feld-Karte (Feld eines Typs, den es schon gibt – bauen oder Seltenheit hochleveln –, Doppelernte oder Feldpflege) und höchstens 2 Waffen-Karten (Freischalten + Upgrades inkl. Harke).
- Neue Feldtypen gibt es nur alle 5 Level (Level 5, 10, 15 …): dann 2 verschiedene neue Typen zur Wahl, solange noch welche fehlen. Die frühere „5 Level keine Feld-Karte“-Sperre ist entfallen.
- Jeder Seltenheitsaufstieg verdoppelt die max. HP des Feldes (`fields.rarityHp`), das Feld wird dabei voll geheilt. Annahme: gemeint ist der Aufstieg, nicht jedes einzelne Draufbauen.
- XP-Kurve flacher: Faktor 1,05.
- Schafe: halb so häufig, höchstens 5 gleichzeitig (überzählige werden zu Waschbären), Wolle und Schild deutlich dunkler, damit nichts mehr überstrahlt.
- Schrotflinte nochmal stärker: Abklingzeit 0,5 s (+50 % Feuerrate), Reichweite 6,75 m (+50 %).

## Startfelder, Heilen, Zitronenbäumchen (16.11.2026)
- Das Spiel startet mit einem Blaubeerfeld in der Gartenmitte (17.11.2026, vorher drei). Startfelder nehmen keinen Schaden, solange noch irgendein anderes Gartenfeld HP hat. Erst wenn alle anderen auf 0 HP sind, werden sie verwundbar (Stand 17.11.2026, siehe „Felder gehen nicht kaputt“).
- Beackern heilt: das beackerte Feld, den beackernden Spieler und im Koop alle Mitspieler, die mit dem Mittelpunkt auf diesem Feld stehen (je 1 HP/s). Die Feldpflege-Karte erhöht beide Werte.
- Zitronenbäumchen ab Level 10 als neuer Feldtyp: kleiner Baum, bei jeder Ernte zuckt ein Blitz zwischen den Zitronen und sie leuchten kurz auf.
- Citrateaser (Munition Zitronen): trifft genau 1 Ziel direkt (16 Schaden, 1 Angriff/s), springt auf bis zu 2 Nachbarn (50 %), die je auf 2 weitere (25 %). Max. 100 % + 2×50 % + 4×25 % = 300 %. Das erste Ziel lässt seine Beute fallen. Spezial-Upgrades: +1 Ziel (3. Glied → 2. Glied → Hauptziel) und +10 % Weiterleitung (4×).
- Treffer-Aufblitzen der Gegner halbiert, damit Bloom nicht mehr überstrahlt.

## Wellen (16.11.2026)
- Gegner kommen in 48 Wellen (`waves.total`, = 2 Tag-Nacht-Zyklen), nach Welle 48 ist die Ernte gerettet (Sieg). (Bis 16.11.2026: 50 Wellen.)
- Eine Welle besteht aus Gruppen (Stößen) aus mehreren Richtungen. Innerhalb der Welle werden die Gruppen größer (50 % → 150 % der Grundgröße), am Ende kommt eine große Schlussgruppe (250 %).
- Die Welle ist vorbei, sobald ihre letzte Gruppe gestartet ist. Die Pause beginnt sofort, auch wenn noch Gegner leben.
- Welle 1: genau 5 Waschbären. Danach wächst jede Welle: länger (+2,5 s), Gruppen größer (+0,8 je Welle), Gruppen dichter; die Pause wird nur minimal länger (+0,1 s).
- Tiere kommen ab Welle: Waschbär 1, Panda 4 (früher, sobald Spargel/Preiselbeere steht), Kröte 7, Igel 11, Schaf 21 (seit 16.11.2026, vorher Schaf 11).
- HUD zeigt dezent „Welle / Gesamt“ (grau während der Pause).
- Testmodus: Im Cheat-Menü (E) kann man jede Welle 1–100 direkt starten.

## Elite-Gegner und XP-Drops (16.11.2026)
- Elite sind selten: ab Welle 4 (1 %, +0,2 % je Welle, max. 5 %), 1,5× so groß, 3× Leben, 2× Angriffsstärke (Kröten-Gift doppelt).
- Elite-Optik: statt rotem Leuchtrand eine leuchtende Outline in der Farbe des Tiers (Augenfarbe: Waschbär blau, Panda orange, Kröte grün, Igel gelb, Schaf gold) mit leichtem Bloom. Tagsüber etwas breiter und heller, damit sie im Hellen lesbar bleibt.
- Jeder besiegte Gegner lässt 1 Blaubeere (XP) fallen, Elite 5. Werte unter `enemies.xpDrop` und `enemies.elite`.

## Waschbär-Boss (16.11.2026)
- Vorerst der einzige Boss. Kommt nur in der letzten Nachtwelle (Welle 24, 48) zu Beginn der Welle; danach wird es Tag. (Bis 16.11.2026: alle 5 Wellen.)
- Ursprünglich: alle 5 Wellen zu Beginn der Welle (zusätzlich zu den normalen Gruppen). 2,4× so groß, violetter Leuchtrand, eigene Lebensleiste oben in der Mitte.
- Leben ≈ 20 normale Waschbären × Wellen-Skalierung (`enemies.scaling`, und Koop-Faktor); seit 16.11.2026 kein extra +6 % je Welle mehr.
- Ablauf in Schleife: 5 s herumliegende Blaubeeren einsammeln (er klaut damit XP) → 2 s aufladen (zittert, leuchtet violett) → Spezialattacke. Jede gesammelte Blaubeere = +3 % mehr Bomben.
- Attacke 1 „Spur“: ein Spur-Kopf verfolgt den nächsten Spieler, schnell wenn der weit weg ist, aber träge bei Richtungswechseln; hinter ihm landen Blaubeer-Bomben (14 Grundzahl).
- Attacke 2 „Karussell“: er dreht sich und spuckt 6 s lang jede Sekunde 3 Spuren in zufällige Richtungen.
- Attacke 3 „Regen“: 30 große Blaubeeren im 0,1-s-Takt, die Hälfte nahe beim Spieler; 0,5 s Zeit zum Ausweichen.
- Bomben landen, leuchten als violett-blauer Kreis und explodieren (8 Schaden an Spielern, halb an Feldern). Besiegt lässt er 30 Blaubeeren fallen. Alle Werte unter `enemies.boss`.
- Annahme: „Erstmal nur diesen“ = nur der Waschbär-Boss; die anderen Bosse kommen später.

## Waffen-Limit (16.11.2026, ersetzt Waffenslots/Tausch)
- Neben der Harke höchstens 3 Waffen (`weaponSlots.max`), also 4 inklusive Harke. Es gibt keinen Tausch und keine inaktiven Waffen.
- Sobald 3 Waffen gewählt sind, bietet das Level-up keine weiteren Waffen mehr an, keine Felder dieser Waffen und auch keine Upgrades dazu (Doppelernte). Blaubeerfelder bleiben immer möglich.

## Pause-Übergänge (16.11.2026)
- Jede Pause (Level-up, Pausemenü, Testmenü) und jedes Weiterspielen läuft weich: 0,5 s wird das Spiel langsamer bis zum Stillstand bzw. wieder schneller (`transitions.slow`), die Oberfläche blendet in 0,25 s ein/aus (`transitions.uiFade`).
- Dazu dezente Sounds: absteigendes Rauschen beim Pausieren, aufsteigendes beim Weiterspielen (`ui.pauseIn` / `ui.pauseOut` in sounds.yaml).

## Chilifeld und Flammenwerfer (16.11.2026)
- Chilifeld ab Level 10 als neuer Feldtyp, parallel zum Zitronenbäumchen (beide kommen bei den Neue-Feldtypen-Karten in den Topf). 1 Chili alle 0,5 s. Buschige Pflanze mit vielen roten, leicht leuchtenden Chilis; das Beet hat Lava-Risse, die bei jeder Ernte aufglühen und langsam wieder absinken (Atmen), dabei steigen ein paar Funken auf.
- Flammenwerfer (Munition Chilis): chili-förmige Düse an der Hand, 30°-Flammenkegel, 3,5 m, schwenkt 40° um die Zielrichtung (links → rechts → zurück in 1,5 s). 8 Chilis pro Sekunde (8 Flammenstöße à 1 Chili). Wird wie der Citrateaser beim nächsten Level-up nach dem Bauen garantiert angeboten.
- Annahme Brand: Jeder Flammenstoß, der einen Gegner erwischt, gibt 1 Stapel (max. 6). Pro Tick (0,5 s) Schaden = Stapel × 1 % der max. HP (Elite 0,6 %, Boss 0,2 %), danach 1 Stapel weniger. Brennende Gegner glühen orange und qualmen Funken. Brand-Schaden wird als eine orange Zahl pro Sekunde zusammengefasst, damit es nicht flimmert. Brand trifft auch springende Kröten, die Flamme selbst nicht.
- Annahme Reichweite 3,5 m (war offen). Die Schaden-Karte erhöht die Brand-Prozente um 20 % je Stufe.
- Zirkel-Upgrade: +30° Schwenk, +5° Flamme, Dauer pro Schwenk bleibt 1,5 s. Ab 360° (11. Stufe) dreht die Flamme im Kreis mit +50 % Tempo (2 Umdrehungen/s), danach +10° Flamme und +10 % Tempo pro Stufe, Schluss bei 360° Flamme. Die Karte zeigt Grad bzw. Umdrehungen pro Sekunde (U/s).
- Brand-Tick-Upgrade: Tick × 0,8 bis minimal 0,1 s (8 Stufen). Da jeder Tick einen Stapel verbraucht, brennt der Stapel schneller ab: mehr Schaden pro Sekunde, gleicher Gesamtschaden je Stapel.
- Alle Werte unter `skills.chili`, `upgrades.chiliSweep`, `upgrades.chiliTick`, Feld unter `plants.chili`.

## Gegnertypen überarbeitet (16.11.2026)
- **Betäubt (Stun), neue Definition für Spieler und Gegner:** Tempo für Bewegung und Angriffe startet bei 0 und steigt über die Stun-Dauer linear wieder auf normal. Beim Spieler laufen auch alle Abklingzeiten im Stun-Tempo, und jede Waffe muss erst einmal abklingen, bevor sie wieder feuert. Kein Rückstoß mehr durch Gegner.
- **Waschbär:** greift nie an (weder Spieler noch Felder), streunt zwischen den Feldern umher, sammelt 5 XP-Blaubeeren und haut damit ab. Fällt sein Leben unter 50 %, haut er sofort ab, mit allem, was er schon trägt (`fleeBelow`). Der Boss-Waschbär ist davon ausgenommen.
- **Roter Panda:** greift Spieler in Aggro-Reichweite an, sammelt bevorzugt Preiselbeeren und Chilis, sonst jede andere Frucht (auch XP), bei 5 haut er ab. Ohne Früchte greift er Felder an.
- **Frosch:** leuchtet und schimmert, solange er sitzt, das Leuchten geht beim Absprung aus. Die Zunge (dicker, mit Spitze, Treffer-Spritzer) schlägt sichtbar zu, bevorzugt auf Kohl- und Zitronenfelder, in Aggro-Reichweite auf Spieler.
- **Schaf:** Anlauf-Richtung wird beim Start des Anlaufs einmal festgelegt und nicht mehr nachgeführt, Anlauf 1 s statt 2 s. Trifft es den Spieler: comicartige Staubwolke um ihn, 1 s Stun, kein Rückstoß.
- **Igel (neu):** kommen statt der Schafe ab Welle 11, immer als Gruppe aus 3–4 Tieren aus einer Richtung. Stachelig, langsamer (1,8 m/s). Alle 2 s plustern sie sich ruckartig um 30 % auf (Stacheln funkeln einmal, Ring zeigt die Reichweite) und ziehen sich in 1,8 s wieder zusammen. Nur beim Aufplustern machen sie Schaden: Spieler in Stachel-Reichweite und das Feld, auf dem sie stehen. Sie fressen bevorzugt alle Beeren (Blaubeeren und Preiselbeeren), gefressene Beeren sind weg.
- **Resistenzen:** 30 % weniger Schaden (`enemies.resistance`): Panda durch Chilis und Preiselbeeren (auch Blutung), Schaf durch Spargel, Frosch durch Kohl (Bombe und Lache) und Zitronen, Igel durch Blaubeeren und Preiselbeeren. Waschbär ohne Resistenz. Annahme: „Blaubeeren“ zählt erst, sobald es eine Blaubeer-Waffe gibt; die Harke zählt zu keiner Frucht.
- Annahmen: „10 Level später“ = 10 Wellen später (Schaf ab Welle 21). Igel-Schaden 2 je Aufplustern, Igel-Leben 6.

## Spargel-Armbrust und Beerenshotgun (16.11.2026)
- **Spargel-Armbrust** statt Spargelgewehr: Der Spieler hält beim Schießen eine Armbrust (Holzschaft, Bogen aus zwei Spargelstangen, Sehne, aufgelegter Spargel-Bolzen), die Spargel als Bolzen verschießt. Neuer Sehnen-Sound.
- Sie feuert nicht mehr gleichmäßig, sondern in **Salven aus 3 Bolzen** (0,1 s Abstand), dann Pause. Salve alle 0,75 s, also Ø 4 Bolzen/s wie vorher: gleicher Durchschnitts-DPS. Jeder Bolzen kostet 1 Spargel und zielt neu. Eine angefangene Salve läuft zu Ende, solange Spargel da ist. Das Abklingzeit-Upgrade verkürzt Salve und Pause gleichermaßen. „Bereit“ zählt mit 3 Spargel pro Salve. Werte `skills.asp.cooldown/burstShots/burstGap`.
- **Beerenshotgun:** Streuung zufällig statt gleichmäßigem Fächer, normalverteilt um die Zielrichtung (σ 20°), hart begrenzt auf 80° (±40°). Dadurch landen grob 2/3 (gemessen etwa 70 %) der Beeren in den inneren 40°. Feuerrate −20 % (0,5 → 0,625 s). Das +1-Projektil-Upgrade macht den Kegel nicht mehr breiter. Werte `skills.cran.pellets/cone/spreadSigma`.
- **Liegende Beeren:** Jede Beere, die nichts trifft, bleibt 2 s liegen (schwillt an, pulsiert schneller) und platzt dann zu einem roten Fleck: 50 % des Beerenschadens an allen Gegnern im Radius 0,6 m (ohne Blutung, keine fliegenden Kröten). Ersetzt die alten Beeren-Minen. Werte `skills.cran.splashDelay/splashDamage/splashRadius`.
- Annahme: Die bisherige Minen-Karte wird zur Karte **Platzschaden** (+10 Prozentpunkte je Stufe, 50 → 100 %, `upgrades.cranSplash`), weil jetzt ohnehin alle verfehlten Beeren liegen bleiben.

## Level-up-Karten (16.11.2026)
- Upgrade-Karten: unter den Werten eine Erklärzeile, meist ein Wort (Reichweite, Kegelbreite, Abklingzeit …). Texte in `names.hints` (Suche: ganzer Karten-Key, dann Teil nach „_“, dann Teil davor).
- Waffen-Freischaltkarten sind größer, in der Waffenfarbe leuchtend umrandet, mit wanderndem Glanz. Alle Werte stehen als Icon-Chips da (Schaden, Reichweite/Radius, Abklingzeit, Munition pro Angriff, ggf. Durchbohren/Kettenradius/Schwenk), der Spezialeffekt knapp darunter (`names.effects`).
- Alle drei Karten kippen wie echte Karten zur Stelle unter Maus bzw. Finger (die gedrückte Seite geht nach hinten) und schimmern dabei (Lichtfleck + Holo-Streifen). Mobile: Finger auf der Karte ziehen. Im Hochformat bleibt senkrechtes Wischen zum Scrollen frei. Bei „Bewegung reduzieren“ aus.
- Das Rückstoß-Upgrade der Harke ist entfernt (16.11.2026), die Harke braucht es nicht. `rake.knockback` ist ein fester Grundwert (seit 17.11.2026 0,3 m).

## Feuer-Mechanik, Flammen-Shader, Fauch-Sounds (16.11.2026)
- Brand nicht mehr an Gegner-HP gekoppelt, sondern an die Waffe (Ersatz für die Prozent-Regel oben): Jeder Flammenstoß, der trifft, macht 1 Sofortschaden und gibt 1 Brand-Stapel (max. 6). Brennen tickt alle 0,5 s mit Stapel × 0,5 Schaden und erlischt 3 s nach dem letzten Treffer (jeder Treffer frischt auf). Wer in der Flamme bleibt, brennt also immer heißer.
- Flächenbrand: Stirbt ein brennender Gegner, springt die Hälfte seiner Stapel (mind. 1) auf alle Gegner im Umkreis von 1,5 m über, mit Feuerring. Gegnerhaufen brennen dadurch in Ketten ab.
- Schaden-Karte: +20 % auf Sofort- und Brandschaden. Brand-Tick-Karte bleibt (× 0,8 bis 0,1 s).
- Werte: `skills.chili.damage`, `burnDamage`, `burnStacks`, `burnDuration`, `burnTick`, `spreadRadius`, `spreadShare`.
- Flamme als Shader: Rausch-Turbulenz, die nach vorn züngelt, Farbverlauf von Blau-Weiß an der Düse über Gelb und Orange zu Dunkelrot, Zungen reißen zur Spitze hin ab. Drei Schichten übereinander für Tiefe, dazu ein flackerndes orangefarbenes Licht auf Boden und Gegnern und aufsteigende Funken. Beim Zünden schießt die Flamme heraus, beim Loslassen zieht sie sich zurück.
- Sounds aus Freesound (zugeschnitten): Zünd-Stoß beim Losfeuern (4 Varianten), durchgehendes Fauchen als Schleife, Ausklingen beim Loslassen (2 Varianten). Quellen in `CREDITS.md`, Lautstärken in sounds.yaml unter `weapons.chiliStart`, `chiliLoop`, `chiliEnd`.

## Bau-Ansicht und abgestorbene Felder (16.11.2026)
- **Bau-Ansicht (Draufsicht):** Auf jedem bepflanzten Feld steht mittig ein großes Frucht-Icon (dunkle Plakette, goldener Rand), damit sofort erkennbar ist, was dort wächst. Die Seltenheits-Punkte rutschen unter das Icon. Beim Zeigen auf ein fremdes Feld wird das Icon größer und rötlich pulsierend.
- **Überbauen** eines Feldes mit anderer Frucht braucht eine Bestätigung: Dialog unten mittig, altes Feld (rot durchgestrichen) → neues Feld, darunter ✗ und ✓. Ohne Text. PC: Maus, Enter = ✓, Esc = ✗. Gleiche Frucht (Seltenheit steigern) und freie Plätze bauen ohne Nachfrage.
- ~~**Abgestorbenes Feld:** Es fällt sofort ein XP-Geschenk von 1/3 der XP, die insgesamt zum nächsten Level nötig sind, als Blaubeeren auf das Beet (größte Stufen zuerst, verschmelzen nicht). Die tote Pflanze sinkt nach 1,2 s in den Boden und verschwindet, der Platz ist danach frei (kein Überbauen nötig). Werte `fields.deathXpShare/deathRemoveDelay`.~~ Ersetzt am 17.11.2026, siehe „Felder gehen nicht kaputt“.
- ~~Annahme: Der Fruchttyp eines verschwundenen Feldes gilt für Kartenangebote weiter als „vorhanden“ (wie vorher mit dem toten Feld), z. B. für Waffen-Freischaltung und Doppelernte. Stirbt das letzte Feld, ist das Spiel vorbei (kein Geschenk).~~

## Flammenwerfer: Sprite-Feuer und glühender Boden (16.11.2026)
- Die Flamme besteht jetzt aus Sprite-Partikeln aus Kenneys Particle Pack (CC0): Flammenzungen wachsen, drehen sich und zerfallen; Farbe über die Lebenszeit von Weißgelb über Orange zu einem Magenta-Roten Rand; dunkler Rauch steigt am Ende der Flamme auf. Darunter bleibt eine schwache Shader-Flamme als Grundglühen. Brennende Gegner tragen kleine Flammen.
- Boden: Wo die Flamme hinfasst, glüht der Boden mit Lava-Rissen auf (Weißgelb), kühlt über Orange und Rot in ein paar Sekunden ab (`uCool` 1,8 s Halbwertszeit) und hinterlässt einen dunklen Brandfleck, der nach etwa 12 s verschwindet. Die Risse liegen im Weltmaßstab, überlappende Flecken bilden ein durchgehendes Rissmuster.


## Tag-Nacht-Zyklus (16.11.2026)
- Jede Welle (Kampf + Pause danach) ist eine Stunde. 16 Tag-Wellen, dann 8 Nacht-Wellen (16 h / 8 h), danach wieder Tag. Werte unter `dayNight`.
- Die Sonne wandert über die Tag-Wellen von Ost nach West (tief → hoch → tief, Schatten drehen mit), nachts der Mond auf derselben Bahn. Übergänge: Abenddämmerung am Ende von Welle 16, Morgendämmerung während der letzten Nachtwelle (Boss) und der Pause danach. Die Zeit läuft weich nach, springt nie.
- Nachtwellen sind größer und stärker: 1,4× Gegner pro Gruppe, 1,3× Leben, 1,25× Angriff (`dayNight.night`).
- Das ganze Spiel ist heller. Tag: warmes Sonnenlicht, hellerer Boden, Bäume grün im Dunst, schwache Vignette, sanfter Bloom. Nacht: düsterer als der Tag (kühler, leicht entsättigt, stärkere Vignette, Gartenlicht, Laterne und Fackeln), aber heller als die alte Dauernacht.
- Nebel (seit 16.11.2026 abends): kein gleichmäßiger Nebel mehr, nur leichter Distanz-Nebel, der hinter dem Spieler beginnt und sich am Kameraabstand orientiert (Rauszoomen trübt nicht ein). Dazu fein animierte, flache Nebelschwaden, die zwischen den Bäumen entstehen, langsam Richtung Garten kriechen und sich vor den Beeten auflösen. Nachts dichter und bläulich, bei Sonnenaufgang Morgennebel, tagsüber kaum. Glühwürmchen nur nachts, tagsüber treibende Pollen. Augen in den Büschen hauptsächlich nachts (Warn-Augen vor einer Gruppe immer).
- Geräusche: tagsüber Vogelgezwitscher und ab und zu Krähen, nachts Grillen, Fackelknistern und Eule; überblendet mit der Tageszeit (`sounds.yaml`: `ambient`, `calls`).
- Testen: `?h=20` an die URL hängen zeigt fest diese Stunde (0–24).

## Gegner-Skalierung über die Wellen (16.11.2026)
- Leben und Angriff aller Gegner (auch Elite, Boss und Boss-Bomben) wachsen über die Wellen mit derselben Kurvenform wie der XP-Bedarf: Faktor = growth^(w−1) + linear·(w−1), Welle 1 = 1.
- Leben: Welle 10 ≈ 1,6×, Welle 24 ≈ 2,7×, Welle 48 ≈ 5,4×. Angriff: Welle 10 ≈ 1,3×, Welle 24 ≈ 1,9×, Welle 48 ≈ 3,3×. Nachts kommt der Nachtfaktor obendrauf. Werte unter `enemies.scaling`.

## Feld-Stufen im Baumodus (16.11.2026)
- Über jedem Feld eine Reihe aus 5 Rauten = Seltenheitsstufen; erreichte Stufen leuchten in ihrer Farbe (grau, grün, blau, lila, orange). Der Rand des Frucht-Icons hat die Farbe der aktuellen Stufe.
- Unter dem Icon die Produktion als Chip: Frucht-Icon + Früchte pro Sekunde (Durchschnitt inkl. Seltenheit, Nachbarbonus, Doppelernte, Koop-Blaubeeren; ohne Beackern).
- Nur auf Feldern der Frucht, die gerade gebaut wird: Stufen-Leiste zur nächsten Seltenheit, ein Segment pro nötigem Feld, gefüllte Segmente in der Farbe der nächsten Stufe, am Ende eine Raute dieser Farbe. Keine Zahlen. Beim Zeigen blinkt das Segment, das der Bau füllen würde, und, wenn er die Stufe abschließt, auch die nächste Raute.

## Mystische Umgebung mit dem Stylized Nature MegaKit (16.11.2026)

- Alle Umgebungsmodelle stammen jetzt aus Quaternius' Stylized Nature MegaKit (CC0). Die alten Kegel-Bäume, Kugel-Büsche, Felsbrocken, Pilze und Grasbüschel sind ersetzt. Felder, Pflanzen, Tiere, Waffen, Fackeln und Laterne bleiben wie sie sind.
- Aufbau von innen nach außen: Garten (Erde) → Rasenring mit Gras, Klee, Blumen, Kieseln und zwei leuchtenden Hexenringen aus Pilzen → Buschring (hier sitzen die Augen) mit Farnen und Felsen → dichter Wald aus knorrigen Riesenbäumen, toten Bäumen, dunklen Kiefern und ein paar Laubbäumen. Auf den ausgetretenen Pfaden liegen Trittsteine.
- Farben: Laub in Petrol/Blaugrün mit einzelnen violetten Kronen, dunkle Kiefern, graublaue Felsen. Tagsüber leicht türkiser Dunst.
- Nacht: alles ab dem Buschring versinkt im Dunkeln mit kühlem Randlicht (wie vorher die Silhouetten), Pilze und Blumen leuchten, Irrlichter (türkis/violett) schweben zwischen Garten und Wald. Tagsüber leuchten sie nur schwach.
- Im Garten liegt Deko (Kiesel, Gras, einzelne Blüten und Pilze) nur außerhalb der 20 Feldplätze, damit Beete nie Deko durchstoßen.
- Leistung: jedes Modell wird instanziert (eine Zeichnung pro Modell und Material), Dichte je Grafikstufe (hoch 100 %, mittel 70 %, niedrig 45 %). Laubkarten bekommen keine Eigenschatten (sonst flimmern sie).


## Nussbaum und Eichhörnchen (16.11.2026, überarbeitet)
- Begehbarer Bereich vergrößert: Radius 15 → 18 m, man läuft durch den Buschring bis in den Waldrand. Gegner starten dafür bei 18,5 m im Wald.
- Neue Ressource Nuss. Der Nussbaum ist ein neuer Feldtyp (ab Level 5 unter den neuen Feldtypen) und wächst nur auf 6 Lichtungen im Wald direkt hinter dem Buschring, 15,6 m von der Mitte (`forest`); dort stehen keine Bäume, Büsche, Steine oder Farne. Im Baumodus werden für den Nussbaum nur die Waldplätze angezeigt, für alle anderen Felder nur die Gartenplätze.
- Modell: Laubbaum aus dem Stylized Nature MegaKit (CommonTree_1 oder _5, ca. 3,5 m hoch), grün getönt, mit Nüssen in der Krone.
- Nüsse fallen aus der Krone und rollen 1,2–3,5 m vom Stamm weg (nie aus dem begehbaren Bereich). Sie rollen nicht zum Spieler (kein Magnet): man muss hinlaufen und sie aufheben. Harken am Baum schüttelt Nüsse heraus.
- Gegner greifen Nussbäume nicht gezielt an. Nussbäume zählen nicht fürs Spielende und halten die Startfelder nicht unverwundbar.
- Nüsse werden pro Spieler gezählt und oben bei den Ressourcen angezeigt. Wofür sie verwendet werden, ist noch offen (Vorschlag: Munition einer Nuss-Schleuder als neue Waffe).
- Eichhörnchen (ab Welle 3, nur wenn ein Nussbaum steht): startet an einem zufälligen Punkt im 90°-Bereich auf der gegenüberliegenden Seite des Gartens (vom Nussbaum aus) und hüpft im Zickzack zu seinem Baum (jeder Hüpfer schwenkt 40° zur anderen Seite). Kommt ein Spieler näher als 2,5 m, greift es ihn an (normaler Nahkampfschaden). Sonst sammelt es liegende Nüsse (bis 3) und verschwindet damit den Stamm hinauf in der Krone (0,8 s, bis dahin treffbar; die Nüsse sind dann weg). Liegt keine Nuss, flitzt es bis zu 10 s um den Baum und verschwindet dann im Baum. Unter 50 % Leben flüchtet es in den Baum. Ist sein Baum weg, nimmt es den nächsten Nussbaum, sonst flieht es in den Wald.
- Werte: 4 Leben, flink (4,2 m/s, mit Beute 5,5 m/s), Resistenz gegen Kohl und Chili. Laute: hohe, schnelle Waschbär-Laute.

## Feldoptik (16.11.2026, abends)
- Beete gehen weich in die Landschaft über: Umriss nur angedeutet sechseckig (zur Rundung hin, leicht ausgefranst), der Rand blendet in den Boden aus. Keine farbige Randlinie mehr. Seltenheit sieht man im Baumodus (Rauten) und an der Pflanzengröße. Der dezente Ernte-Impuls am Rand bleibt.
- Kein Aufleuchten des Feldes beim Harken. Stattdessen leuchten die Früchte der geharkten Pflanzen auf, je stärker, desto mehr Fläche ihres Dreiecks der Zug überdeckt hat.
- Alle Erd-Decals sind gleich groß (1,8 m) und unverzerrt, die Furchen haben überall den Zinkenabstand der Harke (7,5 cm). Nach außen werden die Decals transparenter.
- Keine Fackeln mehr an den Beeten. Beet-Erde besteht aus mehreren überlagerten Harken-Decals (Furchen in zufälligen Richtungen, ausgefranster, nicht runder Umriss), die grob das Sechseck füllen und organisch darüber hinausgehen. Um jede Pflanze liegt dunkle nasse Erde als eigenes Decal mit unruhigem Übergang zur trockenen Erde. Das Chilibeet bleibt Lavagestein.
- Beeren (Blaubeere, Preiselbeere) sind echte Beeren statt Kugeln: leicht abgeflacht, mit dunkler, eingesunkener Sternkrone, glänzend. Königsblau bzw. himbeerrot, kein milchiges Leuchten. Herumliegende Blaubeeren leuchten nur noch sanft anschwellend, je näher das nächste Level-up ist (max. ca. 1/10 von vorher). Das Leuchten der Beeren am Busch beim Harken ist ebenfalls deutlich schwächer.

## VFX-Labor für Skill-Effekte (16.11.2026)
- Entwickler-Werkzeug unter `vfx.html` (nicht im Spiel verlinkt): Effekte werden dort gestaltet und als JSON exportiert. Erklärtexte sind dort erlaubt, es ist kein Spieler-UI.
- Effekte sind reine Daten aus Ebenen (Partikel, Bodeneffekt, Blitz, Schockwelle, Kristalle, Licht), System in `src/fx/` (siehe `src/fx/README.md`). Später wandern die Spiel-Effekte auf dieses System.
- Startpresets: Feuer (Flammenwerfer), Zitronenblitz, Frostnova, Giftwolke, Kohl-Explosion, Heilung, Betäubung, Blätterwirbel.
- Sprites: Kenney Particle Pack (CC0, schon im Spiel) plus selbst gezeichnete Formen (Leuchten, Funke, Stern, Schneeflocke, Blase, Plus, Blatt, Splitter).

## Spielfigur und Startmenü (überarbeitet 17.11.2026)

- Detaillierte Bäuerin/Bauer, kein Geschlecht wählbar. Immer Latzhose (Träger, Messingknöpfe, Brusttasche), Gummistiefel, Karohemd mit hochgekrempelten Ärmeln. Gesicht und Körperform fest, Augen immer braun. Keine Accessoires, keine Hüte.
- Auswahl direkt im Startmenü, kein eigener Editor-Bildschirm: links kleine Figur auf einem Moos-Podest (ziehen = drehen), darüber der frei wählbare Name, darunter vier kompakte Reihen:
  - Frisur: Pippi-Langstrumpf-Zöpfe, Bubikopf, Tonsur, Afro
  - Haarfarbe: rot, schwarz, hellblond
  - Hautfarbe: dunkelbraun, leicht braun, fast weiß
  - Outfit: blaue Latzhose + pinkes Hemd, schwarze Latzhose + weiß-rotes Hemd, grüne Latzhose + hellgrün-gelbes Hemd
- Würfel rollt Name und Aussehen. Alles wird sofort im Browser gespeichert und im Koop an alle geschickt (Name über den Mitspielern).
- Menü rechts: Logo mit Goldverlauf und Glanz, Einträge Spielen (groß), Koop, Waffentest, Testmodus, Optionen als Serifen-Wörter ohne Kästen; Hover/Fokus mit Goldlinie und Blatt-Marker, Pfeiltasten + Enter. Hintergrund: der Garten mit langsam kreisender, flacher Kamera, aufsteigende Pollen, gestaffeltes Einblenden. Unterseiten im selben Stil (Überschriften mit Goldlinien, Glas-Knöpfe).
- Handy quer wie PC, nur kompakter; Handy hoch: Logo oben, Figur in der Mitte, Menü unten.
- Umsetzungs-Prompt: Projektordner `startmenue/prompt.md`.

## Nachbarboni und Bau-Vorschau (16.11.2026)
- Regel (unverändert): Jedes Feld bekommt +10 % Produktion je Seltenheitsstufe jedes angrenzenden lebenden Feldes, egal welche Frucht (`fields.neighborBonus`, additiv). Gewöhnliche Felder (Stufe 0) geben nichts, ein grünes +10 %, ein blaues +20 % usw. Die eigene Seltenheit zählt zusätzlich ×1,5 je Stufe.
- Im Baumodus zeigt jeder Produktions-Chip den aktuellen Nachbarbonus (Doppel-Hex-Icon + %).
- Vorschau beim Zeigen auf ein Feld: Auf freiem Platz erscheint das neue Feld halbtransparent mit seiner Produktion. Alle Felder, deren Produktion sich durch den Bau ändert, zeigen „alt → neu /s“ (grün mehr, rot weniger). Pfeile auf den gemeinsamen Kanten: grün = Nachbar gibt dem neuen Feld Bonus, gold = das Feld gibt dem Nachbarn Bonus, rot = Nachbar verliert Bonus (Überbauen eines höherstufigen Feldes).
- Handy: erstes Tippen zeigt die Vorschau, zweites Tippen auf dasselbe Feld baut (beim Überbauen danach noch die Bestätigung). Maus baut weiter mit einem Klick.
- 17.11.2026: Die weißen Marker, die am Feldrand wanderten (Ernte-Impuls), sind entfernt. Herumliegende Blaubeeren leuchten wieder dezent von Anfang an (am Tag besser zu sehen) und schwellen zum Level-up hin etwas an.

## Gegner und Boss schwerer (17.11.2026)
- Leben: Waschbär ×1,8 (7 → 12,6), alle anderen Tiere +20 % (Panda 13,2, Kröte 7,2, Igel 7,2, Schaf 3,6 + Schild 7,2, Eichhörnchen 4,8).
- Schaden aller Tiere ×2: Nahkampf 1 → 2, Kröten-Gift 1 → 2, Igel-Stacheln 2 → 4, Schaf-Rammen 4 → 8, Boss-Nahkampf 3 → 6, Boss-Bomben 8 → 16.
- Gegneranzahl +30 % in allen Wellen (`waves.countMultiplier`, wirkt nach `sizeMax`, auch auf Welle 1); Obergrenze gleichzeitig 60 → 78.
- Boss kommt nicht mehr nach Wellen, sondern nach Spieler-Level (`enemies.boss.levels`): zu Beginn der ersten Welle, nachdem Level 20 erreicht ist, dann ab Level 30, 40, 50 usw. Immer nur ein Boss gleichzeitig. Annahme: „Level“ = Spieler-Level (oben links), nicht die Welle. Das Spielende bleibt vorerst bei Welle 48.
- Boss hält 3× so viel aus wie vorher (≈ 33,3 Waschbären à 12,6 statt 20 à 7). Sein Leben ist in 3 Stufen geteilt (zwei Striche im Boss-Balken). Nach jeder verlorenen Stufe lacht er und greift 20 % schneller an (×1,2, dann ×1,44): Sammeln, Aufladen, Bomben-Takt und Nahkampf laufen schneller; die Ausweichzeit der Bomben bleibt gleich.
- Nussbaum vorerst ausgebaut (`plants.nut.disabled: true`): wird im Level-up nicht mehr angeboten, keine Waldlichtungen; damit kommen auch keine Eichhörnchen. Code bleibt, kommt mit einer Nuss-Waffe wieder.
- Preiselbeer-Schrotflinte streut weniger: Kegel 80° → 45°, Standardabweichung 20° → 11°.

## Harkenzug: Zug und Stoß (17.11.2026)
- Jeder Harkenzug ist gleich, nicht mehr abwechselnd links/rechts (`rake.tilt` entfällt). Zuerst wird die Harke in einer flüssigen Bewegung mit Schwung von vorne nach links hinten gezogen (`rake.pullTime`), dann zügig nach vorne geschoben (`rake.pushTime`).
- Schaden gibt es beim Aufprall am Ende des Stoßes. Getroffen wird ~~das Rechteck vor dem Spieler~~ seit dem Abend der Trefferkreis (siehe „Harke: Trefferkreis“), im selben Moment werden die Felder darin beackert und die Kratzspuren erscheinen.
- Getroffene Gegner werden 0,5 s gestunnt (`rake.stun`, Stun-Definition wie überall) und 0,3 m vom Spieler weggestoßen (`rake.knockback`). Bosse bekommen nur Schaden, sonst wären sie bei jedem Zug dauerhaft festgesetzt.
- Richtungswechsel greifen sofort, auch mitten im Zug: Figur und Harke drehen sich mit, der Aufprall geht in die Richtung, in die der Spieler in diesem Moment schaut. Richtung: Zielen (Maus bzw. Zielstick) > nächster Gegner in Reichweite > Laufrichtung > letzte Richtung.
- Mit dem Tempo-Upgrade wird der Zug entsprechend schneller, damit er immer vor dem nächsten fertig ist (höchstens 90 % der Abklingzeit).


## Harke: Trefferkreis (17.11.2026, abends, ersetzt Rechteck und Breite)
- Die Harke ist nur Animation. Schaden kommt aus einem Hit-Collider: Immer wenn die Harke voll ausgefahren ist (Ende des Stoßes), gibt es einen Sphere-Overlap. Alle Gegner, deren Kreis ihn berührt, bekommen Schaden, Stun und Rückstoß.
- Der Kreis liegt zwischen dem Punkt, an dem der Zug vorne endet, und der maximalen Ausdehnung. Sein Durchmesser ist diese Distanz: `rake.diameter` 0,7 m, vordere Kante bei `rake.range` 1,2 m, Mitte also 0,85 m vor dem Spieler. Die Animation zieht immer genau bis zur hinteren Kante des Kreises zurück (mindestens 25 cm vor dem Spieler).
- Die Breite entfällt. Das Upgrade heißt jetzt Durchmesser (`upgrades.rakeDiameter`, +20 cm); der Harkenkopf bekommt entsprechend mehr Zinken. Wird der Kreis größer als die Reichweite, reicht er auch hinter den Spieler.
- Beackern nutzt denselben Kreis: Jedes Feld bekommt Ertrag anteilig zur überdeckten Fläche, Bezug ist die Fläche des Grund-Kreises (Grund-Ertrag pro Zug bleibt damit gleich). Die Kratzspuren füllen den Kreis.
- Alle Harken-Upgrades (Durchmesser, Reichweite, Schaden, Tempo) haben keine Obergrenze mehr.
- Hinweis Balancing: Der Grund-Kreis (0,38 m²) ist kleiner als das alte Rechteck (1,08 m²), die Harke trifft also anfangs weniger Gegner auf einmal.

## Spargel-Spezial-Upgrades (17.11.2026, abends)
- Durchbohren: +1, +1, +1 Ziel, als letzte Stufe „alle Ziele“ (Karte: „4 → alle“). Bei der Coleateral Bomb wirkt „alle“ auch auf die Stacheln.
- Piercing Damage: +10 Prozentpunkte (50 → 100 %). Die Karte zeigt „Piercing Damage“, den bisherigen Wert und dahinter golden „+10 %“.
- Geschossgröße: +100 % additiv je Stufe bis 500 % (4 Stufen). Die Karte zeigt den bisherigen Wert und dahinter golden „+100 %“. Kombiwaffen, die die Geschossgröße behalten, wachsen genauso mit.
- Salve (neu, 5 Stufen): statt 3 Bolzen 4 / 5 / 7 / 9 / 12, als Kette hintereinander in derselben Zeit wie die 3er-Salve (Abstand wird kürzer). Jeder Bolzen kostet weiterhin 1 Spargel (12er-Salve = 12 Spargel). Zählt bei Kombiwaffen wie andere nicht übernommene Spezial-Upgrades als Schadensbonus.
- Goldene Hervorhebung auf Karten: Text in `[[...]]` wird golden dargestellt.

## Beeren-Schrotflinte: Spezial-Upgrades (17.11.2026, abends)
- Mehr Beeren pro Schuss: 6 → 8/10/12/14/16 (`upgrades.cranPellets`, +2, 5 Stufen). Munition pro Schuss bleibt 6.
- Durchbohren (neu): Chance pro Beere, einmal durch einen Gegner durchzufliegen, 0 → 20/40/60/80/100 % (`upgrades.cranPierce`). Gewürfelt wird beim Abschuss je Beere; die durchbohrende Beere macht beim zweiten Gegner vollen Schaden und Blutung.
- Platzschaden liegender Beeren startet bei 25 % statt 50 % und steigt auf 40/55/70/85/100 % (`skills.cran.splashDamage`, `upgrades.cranSplash` +15 Prozentpunkte). Die Hotgun nutzt denselben Grundwert.
- Alle drei Karten zeigen den bisherigen Wert und dahinter golden das Plus, wie beim Spargel.
- Kombiwaffen: Wo „mehr Beeren“ übernommen wird, zählt jede Stufe wie bisher (Hotgun bekommt dadurch +2 statt +1 Beere vor dem Faktor). Durchbohren wird in Kombiwaffen nicht übernommen und zählt als Schadensbonus.

## Kohl: Kohlgas (17.11.2026, abends)
- Mini-Kohl bleibt wie er ist.
- Neues Spezial-Upgrade „Kohlgas“ (5 Stufen, `upgrades.cabGas`): Jeder Kohl-Treffer (auch Mini-Kohl) legt zusätzlich zum Gift den Debuff „Kohlgas“, er hält so lange wie das Gift (`skills.cab.poisonDuration`, ein neuer Treffer frischt ihn auf).
- Stirbt ein Gegner mit Kohlgas, platzt er mit 10/20/30/40/50 % Chance. Alle Gegner im Umkreis von 1 m (`skills.cab.gasRadius`) bekommen den normalen Gift-Debuff des Kohls (Tick-Schaden aus dem Explosionsschaden des Kohls, der das Gas gelegt hat). Kein Kettenausbruch: Die Nachbarn bekommen Gift, aber kein Gas. Auch ein Tod direkt durch die Explosion zählt.
- Karte: „Kohlgas“, bisherige Chance und dahinter golden „+10 %“. In Kombiwaffen wird Kohlgas nicht übernommen und zählt als Schadensbonus.
- Neues Spezial-Upgrade „Poison Damage“ (5 Stufen, `upgrades.cabPoison`): Gift-Tickschaden des Kohls +50 % je Stufe, additiv (100 → 150 … 350 %). Gilt für Kohl, Mini-Kohl und das Gift, das Kohlgas verteilt. Karte: „Poison Damage“, bisheriger Wert, golden „+50 %“. In Kombiwaffen nicht übernommen (zählt als Schadensbonus).

## Citrateaser als Kugelblitz (17.11.2026, abends, ersetzt den Sofort-Kettenblitz)
- Die Zitrone ist ein Zauberstab. Sie schießt einen leuchtenden Kugelblitz geradeaus (Zielrichtung), langsam (`skills.lemon.speed` 3,5 m/s), sichtbar ca. 18 cm groß (`ballRadius` 0,09 m), Flugweite `range` 6 m. Kein Zielsuchen mehr.
- Im Flug trifft der Kugelblitz alle 0,25 s (`tickInterval`) den nächsten Gegner in 0,5 m Umkreis (`tickRadius`) mit 25 % Schaden (`tickDamage`), sichtbar als kurzer Blitz von der Kugel zum Gegner.
- Trifft die Kugel einen Gegner direkt, bekommt er 100 % Schaden und die Kugel vergeht. Danach springt der Blitz auf x weitere Gegner (Upgrade „Kettenziele“ 1/2/3/4/5, je `chainDamage`), immer zum nächsten noch nicht getroffenen Gegner in 2,5 m (`chainRadius`) um den zuletzt getroffenen.
- Upgrade „Rückblitz“ (20/40/60/80/100 %): Für jedes Kettenziel wird einzeln gewürfelt, ob der Blitz zusätzlich zurück aufs Hauptziel springt (Ketten-Schaden). Ausgelevelt bekommt das Hauptziel also 100 % + 5 × Ketten-Schaden.
- Das direkt getroffene Tier lässt seine Beute fallen (wie bisher das erste Ziel).
- Alte Werte `transfer`, `branch` und `upgrades.lemonTargets.order` entfallen.
- Nachtrag (17.11.2026): Ketten- und Rückblitz-Schaden starten bei 50 % (`chainDamage`) statt 60 %. Neues Spezial-Upgrade „Schadenseffizienz“ (`upgrades.lemonEfficiency`): +10 Prozentpunkte je Stufe bis 100 %. Karte: „Schadenseffizienz“, alter Wert, golden „+10 %“.
- Standard-Upgrades der Zitrone: Schaden, Radius, Abklingzeit. Das Reichweite-Upgrade vergrößert beim Citrateaser die Kugel und ihren Tick-Radius (+20 % je Stufe, Karte zeigt den Kugeldurchmesser in cm); die Flugweite bleibt 6 m.
- Kombiwaffen mit Zitrone (Sourbow, Shockgun, Chillightning) bleiben in ihrer Wirkung gleich; sie lesen weiterhin die Stufen der beiden Zitronen-Upgrades (+1 Pfeil / +1 Blitz je Beere / größerer Stromradius bzw. mehr Strom). Nur die Obergrenzen der übernommenen Stufen sind jetzt 5 statt 3+2 bzw. 4.

## Kombiwaffen (17.11.2026)
- Quelle: Bastis Tabelle „PathOfGardening – Waffenkombinationen“ (Claude Doc). Umsetzungs-Prompt: `Kombiwaffen-Prompt.md`. Zahlen in `balancing.yaml` unter `combos`.
- Zehn Kombiwaffen aus je zwei Fruchtwaffen, die Harke ist nicht kombinierbar.
- **Freischaltung:** Haben beide Waffen eines Paares je 5 Upgrades (alle Arten zählen), bietet das nächste Level-up die Kombiwaffe als große Waffenkarte an (vor allen anderen Waffenkarten). Können mehrere Kombis entstehen, kommen mehrere Karten.
- **Verschmelzen:** Die Kombiwaffe sitzt auf dem Platz der Hauptwaffe (gleicher Knopf, gleiche Taste), der Platz der Nebenwaffe wird frei, dort kann später eine neue Waffe gelernt werden. Die Nebenwaffe wird nicht mehr angeboten, ihre Felder schon.
- **Munition:** Frucht der Hauptwaffe. Früchte der Nebenwaffe zählen beim Einsammeln × `subAmmo`, übrige Munition der Nebenwaffe wird beim Verschmelzen genauso umgerechnet.
- **Upgrades:** Schaden, Reichweite und Abklingzeit beider Waffen zählen zusammen. Spezial-Upgrades wirken weiter, wenn sie zur Kombiwaffe passen (`keep`), sonst wird jede Stufe zu +10 % Schaden. Danach bietet das Level-up für die Kombiwaffe Schaden, Reichweite, Abklingzeit und die passenden Spezial-Upgrades an.
- **„Unter Strom“** (Sourbow, Chillightning): Gegner knistert 2 s, alle 0,5 s Schaden an sich und an Nachbarn in 0,5 m, mit kleinen Blitzbögen.
- Annahmen, wo die Tabelle offen war: Kimchi hat Kohl als Hauptwaffe, Chillightning Chili. Die Coleateral Bomb hinterlässt keine Giftlache (nicht erwähnt), die Cabboomberry schon (seit 17.11.2026 abends Gift-Debuff statt Lache, siehe „Kohlbombe als Aufladewurf“). Die Rakete explodiert beim ersten Gegner oder am Ende ihrer 20 m, am Rand der Explosion 50 % Schaden. Shockgun-Blitze verbinden auch Beeren aus verschiedenen Schüssen.
- Test-Menü: Gruppe „Kombiwaffen“ schaltet jede Kombi direkt frei (inkl. 60 Munition).

## Waffentest-Modus (17.11.2026)
- Eigener Menüpunkt „Waffentest“ (der bisherige Testmodus mit Cheat-Menü bleibt).
- Karger Raum ohne Landschaft: nur Erdboden, kein Wald, keine Deko, keine Laterne, kein Nebel. Keine Felder, keine Wellen, keine Level-ups, keine Blaubeeren.
- Spieler startet links (Kamera schaut rechts an ihm vorbei), Gegner kommen am rechten Raumrand und greifen ihn sofort an. Spieler kann nicht sterben, Treffer werden aber angezeigt.
- Waffenleiste oben: alle Waffen (Harke, 5 Fruchtwaffen, 10 Kombiwaffen), Munition unendlich. Wechsel per Klick/Tippen oder Mausrad.
- Gegner pro Minute mit Plus/Minus (Tasten + und − oder Knöpfe), Stufen 0 bis 240.
- Escape (Handy: Pause-Knopf) öffnet die Einstellungen als Seitenleiste (Handy: unten). Dahinter läuft eine Live-Vorschau: der Spieler zielt automatisch auf den nächsten Gegner und feuert dauernd; die Gegner stehen still, es kommen keine neuen, nur Schaden über Zeit (Brand, Gift, Schock) tickt weiter (18.11.2026).
- Einstellungen: Waffe, Upgrades der gewählten Waffe mit − / + und aktueller Stufe (18.11.2026, statt Slidern für balancing.yaml-Werte), Zurücksetzen, Gegnerart (Zufall oder eine Art; Eichhörnchen fehlt, es braucht seinen Nussbaum), Gegner pro Minute, Tageszeit.
- Upgrades: alle Upgrades wie auf den Level-up-Karten (Schaden, Reichweite, Abklingzeit + Spezial-Upgrades). Hinter der Stufe steht das reguläre Maximum („3/5“); darüber ist die Zahl rot. Wo mehr Stufen nichts mehr ändern (z. B. Durchbohren „alle“, Salve, 100 %-Chancen, Flammen-Zirkel, Brand-Tick), endet + am Maximum. Harke und Grund-Upgrades haben kein Maximum. Kombiwaffen zeigen die Upgrades beider Waffen (mit Waffensymbol), weil die Kombi sie zusammenrechnet. Der Flammenwerfer hat kein Abklingzeit-Upgrade.
- Upgrade-Stufen gelten nur im Waffentest und sind beim Neustart/Verlassen weg.

## Felder gehen nicht kaputt, Ertrag nach HP (17.11.2026)
- Felder werden nie zerstört. Bei 0 HP welkt die Pflanze (braun, gestaucht, keine Früchte) und produziert nichts. Der Platz bleibt belegt.
- Ertrag skaliert linear mit den HP: 100 % HP = 100 % Ertrag, 50 % HP = 50 %. Gilt für das normale Wachstum und für den Harken-Ertrag. Die Produktionsrate im Feld-Info zeigt den aktuellen Wert.
- Beackern heilt beschädigte Felder wie bisher, auch Felder mit 0 HP. Sobald ein Feld wieder über 0 HP ist, wächst die Pflanze frisch nach. Draufstehen heilt weiterhin ebenfalls (auch bei 0 HP).
- Beim Fall auf 0 HP gibt es kein XP mehr (das Blaubeer-Geschenk und `fields.deathXpShare/deathRemoveDelay` sind entfernt).
- Gegner suchen sich nur Felder mit HP als Ziel. Startfelder nehmen erst Schaden, wenn alle anderen Gartenfelder auf 0 HP sind. Spielende: alle Gartenfelder auf 0 HP.


## Waffenmodelle (17.11.2026)
- Alle 16 Waffen haben neue, handgebaut wirkende 3D-Modelle (`src/view/arsenal.ts`, Arbeitsanweisung `Waffenmodelle-Prompt.md`): weiche Schattierung statt Flat Shading, gedrehte Profile, gebogene und sich verjüngende Formen, abgerundete Kanten.
- Jede Oberfläche hat eine eigene gemalte Textur mit Relief (Holzmaserung, gebürstetes und abgenutztes Metall, Leder- und Schnurwicklung, Spargelfasern mit Schuppen, Kohlblattadern, Zitronenporen, lackierte Chilihaut). Metall, Lack und glänzende Früchte spiegeln leicht, nachts schwächer.
- Je Waffe eine gedeckte Palette aus 4 bis 6 Tönen (Tabelle im Prompt), Leuchten nur an Ladung, Sprengkopf und Glut.
- Neu in der Hand: Beeren-Schrotflinte (Donnerbüchse aus Kirschholz und Kupfer mit Beeren-Glaskugel) und die geschnürte Kohlbombe. Vorher hatten diese beiden Waffen kein Haltemodell.
- Nahansicht aller Modelle beim lokalen Entwickeln: `arsenal-preview.html` (nicht Teil des Spiels).

## Wellen-Ansage und Countdown (17.11.2026)
- Kurz vor jeder Welle wird „Welle N“ groß mittig eingeblendet (2,5 s, mit Trommel-Horn-Klang), Nachtwellen in Mondblau. Danach laufen die Gegner los.
- Jede Welle hat einen festen Countdown oben mittig: Gruppen-Zeitplan der Welle + 20 s nach der letzten großen Gruppe (Welle 1 ≈ 40 s, Welle 20 ≈ 88 s, Welle 48 ≈ 158 s). Ab 60 s als m:ss, darunter in Sekunden.
- Ab 10 s tickt er hörbar (jede Sekunde ein Holz-Tick, die Zahl pulsiert), ab 3 s sind die Zahlen rot und der Tick höher. Bei 0 ein tiefer Gong.
- Läuft der Countdown ab, ist die Welle vorbei, egal wie viele Gegner noch leben: Alle drehen um, laufen 30 % schneller Richtung Wald (greifen nicht mehr an, sind aber noch treffbar), schrumpfen und verschwinden nach 3 s in einem kleinen Wölkchen. Geklautes Obst lassen sie beim Umdrehen fallen. Noch nicht gestartete Gruppen der Welle entfallen.
- Ersetzt die alte Regel „Welle endet, wenn 90 % der Gegner weg sind“ (`endKilled` entfernt).
- Der Boss dreht nicht ab: Er bleibt, bis er besiegt ist, auch über die Pause und die nächste Welle hinweg. Grund: Ein Bosskampf soll nicht durch Aussitzen enden, und der Boss ist selten genug (nach Spieler-Level).
- Danach Pause mit dezentem Countdown (klein, grau) bis zur nächsten Welle, ohne Ticken.
- Werte unter `waves`: `countdownAfter`, `leaveTime`, `leaveSpeed`, `announce`, `tickFrom`, `redFrom`.

## Tiere: Modelle und Animationen (18.11.2026)
- Alle Tiere (Waschbär, Waschbär-Boss, Roter Panda, Kröte, Schaf, Igel, Eichhörnchen) sind neu modelliert: weiche, prozedurale Formen mit mehrtonigen Fellfarben, Masken, Ringelschwänzen, Hörnern, Warzen. Spezifikation: `Tiere-Prompt.md`. Code: `src/view/animals.ts`.
- Jedes Tier ist ein geriggtes Mesh (Knochen für Rumpf, Hals, Kopf, Kiefer, Ohren, Schwanz, Beine) plus Augen. Geometrie wird pro Art einmal gebaut; 2–3 Draw-Calls pro Tier statt bisher bis zu 80 (wichtig für Mobile mit vielen Gegnern).
- Rennen (18.11.2026, Basti): kein schnelleres Beinwirbeln, sondern Sprunggalopp mit langer Flugphase. Die Schrittfrequenz steigt höchstens um 25 %, der Rest kommt über längere Sprünge: Hinterbeine drücken gestreckt ab, in der Luft greifen die Vorderbeine weit nach vorn, der Körper streckt sich.
- Waschbär-Gesicht: eingedrückte Augenhöhlen mit Brauenwulst, schwarze Maske um die Augen bis auf die Wangen, über den Nasenrücken verbunden, schmale weiße Brauen, weiße Schnauze und weißes Fell unter der Maske, dunkler Strich auf der Stirn.
- Animationen kommen aus den Simulationsdaten: Idle (Atmen, Umschauen, Blinzeln, Ohrzucken), Gangart je Tier an echte Geschwindigkeit gekoppelt, Angriff (Biss + Pfotenhieb, Zunge, Hufscharren, Einrollen, Boss richtet sich auf), Treffer-Rückstoß, Betäubt (Kopf hängt, Wanken), Flucht (Ohren angelegt, Schwanz hoch).
- Tod: Tiere kippen auf die Seite (Kröte auf den Rücken), zucken kurz und sinken nach 1,6 s in den Boden. Höchstens 24 gleichzeitig, sonst verschwinden sie sofort.
- Der Boss hat ein eingerissenes Ohr, eine Narbe und ein rotes Halstuch.
- Vorschauseite für alle Tiere und Animationen: `tiere.html` (nicht im Spiel verlinkt).

## Kacheln und Gebäude (22.11.2026, Classic weitergebaut)
- Alles läuft über Hex-Kacheln: 1 Startfeld in der Mitte plus 4 Ringe drumherum (61 Plätze, `tiles.rings`).
- Jedes Level-up bietet genau 3 Karten: +1 Feldbonus (Ausbau einer Kachelsorte), +1 neues Feld/Gebäude, +1 Waffe (neu oder Upgrade).
- Kacheltypen: Beete (Blaubeere, Spargel, Preiselbeere, Kohl, Zitrone, Chili, Getreide) und Gebäude: Brunnen, Mühle, Saftpresse, Bäckerei, Hühnergehege, Kuh am Pfahl, Käserei, Küche.
- Gebäude verarbeiten automatisch passende Erträge der Nachbarkacheln: Mühle 3 Getreide → Mehl, Hühner 2 Getreide → Ei, Saftpresse 4 Beeren/Zitronen → Saft, Bäckerei Mehl + Wasser (Brunnen) → Brot, Käserei 3 Milch (Kuh) → Käse, Küche 3 beliebige aus Ei/Milch/Saft/Brot/Käse → Mahlzeit. Brunnen und Kuh produzieren von selbst. Werte in `buildings`.
- Kombinationsbonus bewusst klein, nur für gleiche Kacheln. Jede Kachel zählt sich selbst und jeden gleichen Nachbarn mit je 2 % + Ausbauwert. Drei Felder im Dreieck ohne Ausbau: jedes 3 × 2 % = 6 %. Ist eins auf Stufe 1 (+5 %), erhalten seine Nachbarn 2 + 7 + 2 = 11 %. Ausbauwerte: +5, +8, +12, +17, +23, +30 % … (Zuwachs +3, +4, +5, +6 …, unendlich).
- Ausbaukosten: Stufe 1 braucht 1+1 Felder, Stufe 2 2+2, Stufe 3 4+3, Stufe 4 7+4 … gelesen als „gleichartige Kacheln, die man dafür setzt“: Feld auf ein gleiches Feld stapeln (Bau-Vorschau zeigt Kostenbalken).
- Bau-Vorschau beim Hovern: sattgrüner Pfeil zu gleichen Nachbarn (Bonus), gelb-grüner Pfeil zu Gebäuden, die den Ertrag verarbeiten würden, und ein Hinweis „im Einflussradius von x Mühlen“.
- Früchte sammelt man weiter von Hand ein. Waren und Gebäudeprodukte landen vor dem Gebäude und müssen abgeholt werden; Tiere klauen sie auch.
- Mit dem Gebäude interagieren (Harke/Aktion): legt passende Waren aus dem eigenen Beutel nach und beschleunigt die Produktion deutlich, solange man arbeitet (`tiles.feedPerStroke`, `workPerStroke`).
- Tiere greifen Gebäude an. Bei 0 HP ist das Gebäude lahmgelegt (qualmt, hängt durch) und muss mit der Harke repariert werden (`repairPerStroke`).
- Jedes Gebäude hat eigene Sounds (Mühle rattert mit Mahlsteinen und Mehlrieseln, Saftpresse quetscht mit Rattern, usw.).

## XP, Blaubeer-Schrotflinte, Kohlminen (22.11.2026)
- Jede Frucht gibt XP so, dass ein Feld jeder Sorte gleich viel XP pro Sekunde bringt: XP je Frucht = `xp.fieldPerSecond` × Erntezeit / Menge (Blaubeere 1, Preiselbeere 0,625, Spargel 2,5, Getreide 1,5, Kohl 7,5). Waffenfrüchte geben zusätzlich Munition.
- Blaubeer-Schrotflinte ist die Startwaffe (man hat Blaubeeren von Anfang an). Wie die Preiselbeer-Schrotflinte, aber ein Treffer friert das Tier 1 s ein (nicht Bosse), keine Blutung, keine platzenden Beeren. Sie belegt einen Waffenplatz, deshalb `weaponSlots.max` 3 → 4.
- Kohl wird nicht mehr geworfen, sondern ist eine Kontaktmine: wird beim Laufen an die eigene Position gelegt, Gedrückthalten legt je Abklingzeit eine. Explodiert, sobald ein Tier sie berührt (Flächenschaden + Gift wie bisher).
- Minen dürfen leicht überlappen, aber nicht ineinander liegen (Mindestabstand Explosionsradius × `mineSpacing`), nie auf Kacheln. Wird später eine Kachel darauf gebaut, verschwindet die Mine. Höchstens `maxMines` gleichzeitig.

## Balancing per Simulation (23.11.2026)
- Ein Bot spielt die echte Sim ohne Grafik (tools/balance, siehe README dort), Hunderte Läufe je Einstellung, mit 1 Waffe (Blaubeer-Schrotflinte) und mit 2 Waffen. Er nimmt nur Level-ups, die gerade einen echten Vorteil bringen.
- Vorher: jeder Lauf endete bei Welle 8 bis 10. Man war 85 % der Kampfzeit ohne Munition, die Gegnerzahl wuchs von 7 (Welle 1) auf 140 (Welle 10), Kröten-Gift fraß das einzige Feld, und die Freischalt-Karte einer ungewollten Waffe belegte jedes Mal den Waffenplatz.
- Geändert: Blaubeer-Schrotflinte 1 Beere pro Schuss; Gegnerzahl (countMultiplier 0,7, sizePerWave 0,15, durationPerWave 1,0); Gegnerleben wachsen linear (+4 % je Welle); erste Nacht milder (Größe x1,15); XP-Kurve flacher (1,02 / 4,5), damit auch spät noch Level-ups kommen; Boss ab Level 25; Upgrades stärker (+30 % Schaden, Abklingzeit x0,88 je Stufe); Freischalt-Karte gewichtet statt erzwungen, Harken-Karten selten sobald man eine Schusswaffe hat, Waffenfrucht-Felder häufiger auf der Neues-Feld-Karte.
- Ergebnis (48 Läufe je): 1 Waffe Median Welle 42, 23 % Siege; 2 Waffen Median Welle 41, 19 % Siege; 10 % der Läufe enden vor Welle 21 bis 24. Ein Mensch spielt besser als der Bot, die Siegquote sollte also höher liegen.

## Mehlsack und Mehlwolke (23.11.2026)
- Neue Waffe Mehlsack. Die Freischalt-Karte erscheint, sobald eine Mühle steht. Munition ist Mehl: Ab dem Freischalten landet aufgesammeltes Mehl als Munition statt im Beutel. Werte stehen unter `skills.flour`.
- Angriff: Die Figur dreht sich einmal im Kreis (0,45 s) und schleudert Mehl in alle Richtungen. Um sie herum entsteht eine Mehlwolke (Radius 2,6 m, wächst mit dem Reichweite-Upgrade). Sie hält 6 s, die letzten 2 s verpufft sie langsam und ist in dieser Zeit noch entzündbar. Es gibt höchstens 4 unentzündete Wolken gleichzeitig.
- Entzünden: Feuer macht aus der Wolke einen Flammenteppich, also der Flammenwerfer oder ein brennendes Tier, das hineinläuft. Die Flammenwelle frisst sich konzentrisch von der Zündstelle aus durch die Wolke (4 m/s), einmal, und erlischt dahinter wieder. Berührt sie eine andere Wolke, springt sie über (Kettenreaktion).
- Jedes Tier, das die Welle erreicht, bekommt sofort 30 Feuerschaden und brennt danach 3 s (4 Schaden/s).
- Optik: eigener Shader (src/view/flourfx.ts). Die Wolke ist ein geschichtetes Volumen mit Rauschen, Wirbeln und harten weißen Pixeln. Beim Brennen bräunt sie zuerst, darüber läuft eine glühende Dissolve-Kante, dann entsteht der Flammenteppich mit Flammenzungen, Funken, einem flackernden Licht und Hitzeflirren als Bildverzerrung. Alle Grafik-Parameter stehen unter `fx` in balancing.yaml. Bei Grafik „niedrig“ gibt es weniger Schichten, weniger Funken und kein Flirren.

## Hühner, Spiegeleierei, Spiegeleischleuder, Kamera (23.11.2026)
- Hühnergehege: Eier werden als Pyramide gestapelt (4 Schichten: 16 + 9 + 4 + 1 = 30) auf einem Strohbett neben dem Stall (`buildings.hens.stack`). Einsammeln nimmt die ganze Pyramide (von oben nach unten), Diebe nehmen nur das oberste Ei.
- Küche ersetzt durch **Spiegeleierei**: alter gusseiserner Ofen auf Beinen mit riesiger Paellapfanne voller Spiegeleier. Die Pfanne wackelt ab und zu von selbst, die Eier rutschen herum, es dampft, unter dem Herd lodern kleine Flammen, die Ofenklappe hat glühende Schlitze (flackernd, mit Bloom). 1 Ei → 3 Spiegeleier.
- **Spiegeleischleuder** (Bratpfanne, neue Waffe, Freischalt-Karte sobald eine Spiegeleierei steht): Figur dreht sich einmal mit der Pfanne und stoppt fast abrupt; 3 Spiegeleier fliegen brutzelnd mit Dampfschwaden ca. 5 m weit (je 0,2-0,3 m um einen Mittelpunkt, 120° ± 10° auseinander). Kein Schaden. Jedes Ei lockt alle Tiere im Umkreis von 5 m an; insgesamt kann 3 s an einem Ei gegessen werden (3 Tiere je Ei: 1 s). Tiere verteilen sich auf die Eier. Bosse lassen sich nicht ablenken (`skills.pan.boss`).
  - Upgrades: Abklingzeit -10 % (Start 5 s), Anziehradius +1 m, Nährwert +1 s pro Ei.
  - Duft: dünne, flauschige Schwaden ziehen von jedem Ei nach außen (weg vom Mittelpunkt), wabern wellenförmig, drehen gelegentlich um 15-25°, manchmal ein Kringel.
- Kamera: Standard 30 % näher (neue Normalansicht). Pinch-Zoom auf dem Handy (maximal alte Entfernung, minimal nochmal 30 % näher), Mausrad am PC mit denselben Grenzen. Der zweite Steuerknopf auf der rechten Bildschirmseite ist entfernt.

## Erntezyklus der Felder (23.11.2026)
- Neue Feldlogik (Basti, 23.11.2026, ersetzt 5 s Ernte / 10 s Pause): Ein Feld wächst 8 s und ist dann erntereif. Es gibt keine passive Ernte, Ertrag gibt es nur durch Harken. Die Erntezeit läuft nur, solange aktiv geharkt wird (Pausen erlaubt), insgesamt bis zu 8 s, danach wächst das Feld wieder. Harken während des Wachstums beschleunigt es auf bis zu 4 s (`fields.cycle`: grow 8, harvest 8, rakeGrow 2). Der Nussbaum ist ausgenommen.
- Wo die Harke das Feld trifft, ist egal: Es zählt nur getroffen oder nicht (jeder Treffer = `tillStroke`). Die Früchte fallen zufällig von irgendwelchen Büschen des Feldes, ohne Zuordnung zu einzelnen Pflanzen.
- Beim Abernten werden die 6 Pflanzen nacheinander gepflückt: Weizen und Spargel werden zu Stoppeln, Kohl zu Strünken. Beeren, Chili und Zitronen verlieren die Früchte, und der Busch wird dörr und leicht sepiastichig.
  - Beim letzten Ernten verschwinden die Stoppeln.
  - Sound beim letzten Ernten: Weizen Sensen-Rascheln, Spargel/Kohl Knacken, Büsche trockenes Rascheln.
- In der Pause wachsen junge grüne Sprossen (Weizen, Spargel) bzw. die Köpfe (Kohl) nach, und die Büsche werden wieder grün. Kleine grüne Früchte sind zu sehen.
- Kurz vor der Erntereife beginnt ein goldener Schimmer. Bei Erntereife schnappen die Früchte schlagartig in ihre Farbe um, mit einem Erntereif-Glockenspiel (für alle Pflanzen gleich). Sounds nur in der Nähe des Spielers.

## Mehr Übersicht (23.11.2026)
- Gebäude leuchten nicht mehr (Ofenklappen, Glut, Fenster, Wasser/Saft nur noch schwach). Liegende Waren glühen nur noch leicht (40 %).
- Bloom nachts nur noch für wirklich Helles (Schwelle 0,97, Stärke 0,8): Laternen, Schüsse und erntereife Früchte, die nachts dezent und langsam pulsieren. Glühwürmchen seltener. Spiegeleier matt, damit die Pfanne unter dem Gartenlicht nicht blendet.
- Alle Tiere und die Spielfigur haben eine dunkle Outline (Tinte). Elite-Gegner leuchten nicht mehr, sind nur größer, halten 5x aus (vorher 3x) und haben einen größeren Lebensbalken. Der Boss behält seine violette Outline.
- Frösche sind blau mit goldenen Augen. Sie sitzen länger (Sprung 1,2 s, davon 35 % in der Luft, Flugtempo = speed / airShare, Durchschnittstempo gleich), springen 2,5x so hoch und machen sich vorher kurz flach.
- HUD nach Bastis Skizze: Level-Kreis mit blauer XP- und roter HP-Leiste oben links, Pause oben rechts, Rohstoffliste rechts als „Zahl, Symbol, Name“.

## Lager-Truhe, Startwahl und Beeren-Schrotflinte (23.11.2026)
- In der Mitte steht eine große Holztruhe auf einem Erd-Hexfeld (`chest`). Alle Ressourcen der Spieler (Munition und Beutel) gelten als dort gelagert, auch wenn man sie bei sich aufsammelt.
- Waschbären stehlen aus der Truhe statt von Feldern. Höchstens 10 gleichzeitig (`chest.maxThieves`), gleichmäßig im Kreis um die Truhe verteilt. Jeder Dieb trägt zu Beginn 5 Früchte, +0,5 pro Welle (`carryStart`, `carryPerWave`). Ist er voll, rennt er schnell weg (`fleeSpeed`). Alle anderen Waschbären greifen den Spieler an. Gestohlenes, das man zurückholt, gibt keine XP.
- Spielstart: Wahl aus drei Startfeldern, Brombeere, Heidelbeere oder Preiselbeere (`arena.startChoice`). Startwaffe ist immer die Schrotflinte. Sie verschießt die gewählte Beere; Wechsel mit Q bzw. Tippen auf das Beeren-Symbol am Knopf, bei leerer Beere wird automatisch gewechselt. Getötete Tiere lassen die Beere fallen, die die Schrotflinte gerade lädt.
- Debuffs der Beeren:
  - Heidelbeere (blau): Freeze 1 s, keine Bewegung und kein Angriff. Physischer Schaden gegen Gefrorene +50 % (`blue.frozenBonus`).
  - Brombeere (dunkelviolett): Dornenfessel 3 s. Dornen wickeln sich zweimal um das Ziel und einen direkten Nachbarn (einmaliger Versuch beim Auftragen, Umkreis 0,5 m). Beide sind 20 % langsamer und bekommen 1 physischen Schaden/s.
  - Preiselbeere (blutrot): Bleeding 5 s, Tick alle 0,5 s, 2 Schaden/s (doppelt so viel wie Dornen), nur wenn sich das Tier bewegt (nicht bei Freeze oder Stun).
- Preiselbeere und Brombeere sind keine eigenen Waffen mehr; Kombis mit der alten Preiselbeer-Waffe sind im normalen Spiel vorerst nicht erreichbar (Testraum weiterhin).
- Büsche: Brombeere dunkel mit kühl-dunkelgrünen, teils rötlichen Blättern, Dornenranken und einzelnen größeren Beeren aus Steinfrüchtchen. Preiselbeere kompakt mit kleinen, satt grünen Blättern und Trauben aus 3-4 kleinen Beeren. Heidelbeere mit gemischt satt- und dunkelgrünen Blättern und Trauben aus 2-3 etwas größeren Beeren. Alle drei Beerenfelder bringen 1 Beere pro 2 s.

## Werkstatt, Ideen und Feldregeln (23.11.2026, Thread „Werkstatt-Shop mit Ideen und Feldregeln“)
Ersetzt das bisherige Level-up-Kartensystem (Feldbonus / neues Feld / Waffe).
- **Ideen:** Jedes Level-up gibt jedem Spieler eine Idee. Sie erscheint als Glühbirne (2D, schwarze Outline, gelbes Licht) rechts neben der XP-Leiste, ab 10 Stück mit Zahl (`werkstatt.maxBulbs`). Beim Level-up-Bildschirm leuchtet neben der Levelzahl eine Glühbirne auf.
- **Level-up im Kampf:** Statt Karten erscheinen 3 Hexfelder (`fieldPool.offers`). Darauf groß das Feld oder Gebäude, darüber schwebend das Produkt, darunter links Ausgangsprodukt und rechts Endprodukt mit Symbol, Name und Pfeil. Ein Hexfeld setzt man entweder als neues Feld (Level 1) auf einen freien Platz oder als Ausbau auf ein Feld desselben Typs. Fremde Felder werden nicht mehr überbaut.
- **Feldregeln:** Start auf Level 1, höchstens Level 3 (`tiles.maxLevel`). Level 2 = Level-1-Feld + 1 weiteres Feld, Level 3 = Level-2-Feld + 2 weitere (4 Felder in Summe). Die Ertragssteigerungen je Level und für gleiche Nachbarn bleiben wie festgelegt (`tiles.bonusBase`, `upgradeFirst` …).
- **Pool:** Die gewählte Startbeere schließt die anderen beiden aus. Danach tauchen nur noch das Startfeld, Weizen, Mühle, Bäckerei und (nach Freischaltung) der Brunnen auf (`fieldPool.types`). Es erscheint nur, was gerade irgendwo gebaut werden kann. Reicht der Pool nicht für 3 Hexfelder, füllt Kräutertee auf.
- **Verarbeitung (`chains`):** Stufe 1 (Mühle) braucht pro Mühlen-Kachel ein Weizenfeld auf Level 3, also 4 Weizenfelder auf Level 3 für eine Mühle auf Level 3. Stufe 2 (Bäckerei) braucht pro Bäckerei-Kachel eine Mühle auf Level 3, eine neue Bäckerei nur direkt neben einem Brunnen. (Lesart von Claude: Die Bäckerei steigt nach derselben Regel wie die Mühle auf.) Weitere Ketten (Saftpresse, Darre, Fermentierer …) lassen sich dort eintragen.
- **Brunnen:** Alle Anbaufelder (keine Gebäude, keine Waldbäume) bekommen +10 % Ertrag, mit Level 2 18 %, mit Level 3 24 % (`buildings.well.cropBonus`). Mehrere Brunnen addieren sich nicht, der beste zählt. Er liefert weiter Wasser für die Bäckerei. Er muss erst in der Werkstatt freigeschaltet werden (goldene Idee).
- **Werkstatt:** Nach jeder Welle wird an der Truhe in der Mitte eine Werkbank gedeckt (über der Truhe schwebt eine Glühbirne mit der Zahl der Ideen). Wer in den Kreis um die Truhe läuft (`werkstatt.radius`), öffnet sie; wer schon dort steht, nach `openDelay` s. Schließen mit „Weiter“ oder Esc, erneutes Öffnen durch Hinaus- und wieder Hineinlaufen. Solange alle Spieler in der Werkstatt sind, steht die Welt still (auch der Pausen-Countdown).
  - Auf dem Tisch: 6 normale Ideen für je 1 Glühbirne (Waffen-Upgrades: Schaden, Tempo, Reichweite, Schrot, Durchschlag, Harke …) und 1 größere goldene für 2 (Brunnen freischalten, neue Waffe wie der Mehlsack sobald eine Mühle steht; sonst ein doppeltes Upgrade „Meisterstück“). Gekaufte Ideen bleiben als abgehakter Zettel liegen. Rechts eine Liste aller Früchte und Waren im Besitz. Jede Pause wird neu gedeckt.
  - Gestaltung nach Bastis Skizze: Holz-Werkbank in leichter Perspektive (linke Kante gerade, rechte schräg), Pergamentzettel mit Nadel, goldene Idee unten rechts, Werkzeug in der freien Ecke. Handy hoch: Liste oben als Leiste, goldene Idee in eigener Zeile.

## Gebäude nur mit Handarbeit, Saftpresse und XP-Quellen (23.11.2026)
- Mühle, Saftpresse, Bäckerei usw. heißen hier „Gebäude“. Verarbeitende Gebäude arbeiten nur, solange jemand dort harkt (tillDuration nach jedem Schlag) und die Zutaten drin sind. Quellen (Brunnen, Kuh) laufen weiter von selbst. Der frühere Extra-Schub pro Harkenschlag entfällt: das Gebäude läuft in Echtzeit × Feldstufe.
- Saftpresse (Hexfeld im Level-up, Stufe 1 wie die Mühle: jedes Beerenfeld auf Level 3 schaltet 1 Kachel frei): presst immer die Beere, von der der harkende Spieler am meisten hat, bis sie leer ist, dann die nächste. Der Saft wird sofort getrunken = XP, doppelt so viel pro Sekunde wie ein Anbaufeld (juice.xpFactor 2). Ein Ausbau der Presse presst schneller und gibt damit mehr XP.
- Über der Presse ein dünner Balken je gepresster Beere mit Effekt-Icon (Bleeding, Freeze, Thorns). 60 s aktives Pressen einer Beere füllen ihn; jedes Mal +1 % Wirkungsdauer des Effekts (Preiselbeere Bleeding, Blaubeere Freeze, Brombeere Dornenfessel), mit kleinem Farbspritzer und aufsteigendem „+1 % …-Effizienz“. Der Fortschritt gilt für alle Spieler.
- XP kommt aus Ernte (inkl. Gebäude und Saft) und Gegnern. Ziel: Gegner im Schnitt ca. 1/3 mehr als Ernte pro Runde. Bot-Simulation (60 Läufe): mit festem XP pro Tier lag die Ernte bei 3-7× den Gegnern in frühen Wellen, weil die Ernte pro Runde fast gleich bleibt und die Tierzahl wächst. Deshalb sinkt der XP-Faktor pro Tier leicht (enemies.xpScale: 6,5 × 0,953^(Welle-1): Welle 10 ×4,3, 20 ×2,6, 30 ×1,6, 40 ×1,0) und die Ernte-XP ist 40 % niedriger (xp.fieldPerSecond 0,3). Ergebnis: Gegner/Ernte ab Welle 4 etwa 1,1-1,5, Schnitt 1,3; Levelkurve wie vorher.
- Kuh, Milch, Käserei und Käse sind vorerst ausgebaut (Basti, 23.11.2026). Modelle und Sounds bleiben im Code, die Werte in balancing.yaml sind auskommentiert.
- Saftpresse-Look (Basti, 23.11.2026): Saftflecken in den drei Beerenfarben rund um die Presse, keine losen Beeren daneben. In der Presse liegen Beeren der aktuellen Sorte und werden bei jedem Pressen zerquetscht (Zermatschgeräusch, Saft quillt in der Beerenfarbe über den Rand). Unten läuft der Saft in eine kleine Flasche; volle Flaschen hüpfen in eine Reihe auf dem Hexfeld (max. 8) und geben beim Einsammeln die XP. Ist die Reihe voll, gibt es die XP direkt.

## Erntezeiten je Feld, Beerenmenge, Kohl und Mehl (23.11.2026)
- Erntezyklus je Pflanze (`plants.x.grow` / `harvest`, sonst `fields.cycle`): Standard 8 s wachsen, 4 s ernten. Weizen 6 s / 3 s. Kohl 12 s / 2 s, dafür mehr pro Ernte (ca. 7-8 statt 6). Chili 16 s / 4 s, Menge so angepasst, dass pro Zeit etwa gleich viel herauskommt. Harken während des Wachstums halbiert die Wachstumszeit höchstens.
- Beerenmenge halbiert (Intervall 2 -> 4 s), XP je Beere dadurch verdoppelt. Später am selben Tag nochmal halbiert (4 -> 8 s, XP je Beere wieder x2): man soll zwischendurch Beerenmangel haben und andere Waffen nehmen.
- Kohlminen: 2 pro Sekunde (Abklingzeit 0,5 s, Mindestabstand = Explosionsradius).
- Mehlsack: gedrückt halten, im Laufen entsteht alle 0,4 s eine kleine Mehlwolke (2/5 des alten Radius, 1 Mehl je Wolke, keine Drehung mehr, bis zu 16 Wolken).

## Eindeutige Feldzustände, freilaufende Hühner, Gegner leichter (23.11.2026)
- Alle Zustandswechsel der Felder sind schlagartig, ohne sanftes Überblenden:
  - Reif und während der Ernte: volle Pflanzen, große farbige Früchte, Weizen golden-gelb. Was die Harke abschüttelt, wächst sofort sichtbar nach.
  - Ernte vorbei: der Strauch vertrocknet sofort, die Beeren werden braun. Weizen- und Spargelhalme welken und knicken ab. Kohl verdorrt, schrumpft und verweht als Staub.
  - Nach gut einem Drittel der Wachstumszeit: klein und grün (kleine grüne Früchte, grüne Halme). Bei Reife sofort groß und farbig.
- **Update 24.11.2026 (alle Pflanzen außer Weizen, Weizen bleibt wie oben):**
  - Wachstum in 2 Stufen: erste Hälfte ganz klein (ohne Früchte), zweite Hälfte klein mit kleinen grünen Früchten.
  - Erntereif: auf einen Schlag volle Größe, Früchte größer als vorher (Beeren am deutlichsten). Beerensträucher (Blau-, Brom-, Preiselbeere) haben reif etwas entsättigtere, leicht bräunliche Blätter.
  - Jede geerntete Pflanze ist sofort wieder ganz klein und grün. Keine Verwelkt-Phase mehr (kein Vertrocknen, kein Kohl-Staub).
- Hühner ohne Stall und Zaun: 5 Hühner laufen frei auf dem Feld herum und picken. Wenn nicht gearbeitet wird, setzen sie sich hin und schlafen.
- Gegner etwas leichter: `waves.countMultiplier` 0,7 -> 0,6 (Beerenmenge und Beeren-XP bleiben).

## Shop alle 5 Level, Boden aus dem Hof-Spiel, Nebel statt Wald (23.11.2026)

- Die Werkstatt (Shop) öffnet sich alle `werkstatt.everyLevels` Level (5, 10, 15 ...) von selbst für alle Spieler, direkt nach der Level-up-Karte. Kein Hinlaufen zur Truhe mehr, kein Marker über der Truhe. Die Welt steht still, solange alle im Shop sind; die Glühbirnen sammeln sich bis dahin an (1 je Level).
- Während der Shop offen ist, wird die 3D-Welt nicht gerendert; der Shop hat einen eigenen dunklen Hintergrund.
- Leistung (Messung 23.11.): Wald, Büsche, Gras und Deko waren rund 78 % aller Dreiecke und wurden zusätzlich im Schattenpass gezeichnet. Darum gibt es keine Umgebung mehr außer dem Boden: rundherum Nebel (Boden geht ab ~12,5 m in die Nebelfarbe über, dazu treibende Nebelbänke), Augen leuchten im Nebel, Irrlichter bleiben. Laternenpfahl und sein Licht sind weg.
- Boden = FreeStylized-Texturen wie im Hof-Spiel (KTX2-Array, ein Draw Call, Handy 512 px ohne Normalen). Überall Wiese (Grass 01 mit Grass 04-Flecken), nasse dunkle Erde (Ground 02/06, glänzender) nur um und zwischen Feldern, Gebäuden und der Truhe. Neue Felder: die Wiese dort und drumherum wird in ~1,5 s zu nasser Erde.
- Felder und Gebäude-Plätze sitzen im Hexgrid und sind grob hexförmig, aber kein exaktes Hexagon: der Rand ist unregelmäßig und fadet nach außen aus (Basti, 23.11.2026, nach kurzem Test mit exakten Hexagonen). Die nasse Erde drumherum ist ebenfalls ein etwas größeres Hexagon je Feld (Basti, 23.11.2026: "nicht wie Schachbrett").
- Gebäude bewegen sich nur, solange jemand dort arbeitet (harkt): Mühlenflügel stehen sonst still, Brunnenkurbel, Presse, Backofen-Rauch ebenso (Basti, 23.11.2026). Der Brunnen liefert sein Wasser weiterhin passiv.

## Körner-MP (23.11.2026)
- Getreide bekommt eine eigene Waffe: eine Maschinenpistole aus Holz (Eschenschaft, Walnussgriffe, Holzlauf im gelochten Messingmantel, Trommelmagazin mit Sichtfenster voller Körner, Weizenähre am Schaft). Freischalt-Karte wie bei den anderen Feldwaffen, sobald ein Getreidefeld steht. Weizen ist damit Munition (liegt weiter in der Truhe und kann wie bisher in Gebäude).
- 10 Körner pro Sekunde, wenig Schaden (1,6 je Korn, physisch), schnelle Körner (24 m/s), Reichweite 7,5 m (Schrotflinte 6,5 m). 1 Weizen = 1 Korn.
- Hitze: Dauerfeuer heizt sie auf, nach 3 s ist sie heiß und blockiert (Dampf, Zischen), bis sie ganz abgekühlt ist (2 s von heiß bis kalt, Abkühlen beginnt 0,3 s nach dem letzten Korn). Kalt schießt sie sehr genau (1°), je heißer, desto mehr Streuung (bis 14°). Kleine Hitzeleiste unter der Figur: gelb → orange → rot, blinkt rot, solange sie blockiert.
- Upgrades: Schaden, Reichweite, Feuerdauer (+25 % Zeit bis heiß je Stufe, `upgrades.wheatDuration`). Kein Abklingzeit-Upgrade.
- Ernte als Countdown (23.11.2026): Bei allen Büschen und beim Getreide vertrocknen während der Erntezeit die 6 Büschel nacheinander (braune Blätter/Halme, braune Beeren bzw. Ähren, Getreide knickt ab). Ist das letzte Büschel durch, ist die Ernte vorbei. Die Früchte fallen weiter zufällig vom ganzen Feld.


## Werkzeuge je Feld, Handmühle, Werkstatt-Tisch (23.11.2026)
- Das Werkzeug richtet sich nach dem Feld vor der Figur (Mitte des Trefferkreises, gewählt zu Beginn jedes Schlags): Weizen = einhändige Sichel, Beerenfelder (Blau-, Brom-, Preiselbeere) = kleiner Handrechen, sonst die Harke.
- Jeder Schlag (Ernten und Angriff) ist gleich: kurz ausholen, dann ein Schwung nach vorn über ca. 60°, zufällig von links nach rechts oder umgekehrt.
- Brunnen hat eine sichtbare Kurbel (Eisenarm + Holzgriff), die sich dreht, solange dort gearbeitet wird, egal wo die Figur genau steht.
- Mühle ist kein Windrad mehr, sondern eine kleine Handmühle (zwei Mühlsteine auf einem Holzgestell, Kurbelgriff am oberen Stein, Mehlhaufen + Sack), etwa so groß wie Truhe/Brunnen. Der obere Stein dreht sich nur beim Arbeiten.
- Werkstatt: Hintergrund ist das eingefrorene Bild der Welt (am Rand leicht abgedunkelt), kein brauner Raum mehr. Auf Laptop/PC kommt der große Tisch vom linken Bildschirmrand herein (rechte Kante perspektivisch schräg), Vorrat-Liste rechts.

## PC-Steuerung (23.11.2026)
- Linksklick = Harke (ernten, auch gegen Tiere), Leertaste = mit der aktiven Waffe schießen (halten = Dauerfeuer), Tab = nächste Waffe. Q wechselt weiter die Beere der Schrotflinte.
- Die aktive Waffe ist immer eine Schusswaffe, sobald eine geladen ist (die Harke hat ihren eigenen Knopf). Steuerungsseite in den Optionen angepasst.

## Startbeeren, Debuffs, Chili + Kohl in der Werkstatt (24.11.2026)
- Die drei Startbeeren (Blau-, Brom-, Preiselbeere) sind in Erntezeit, Menge und XP identisch. Auch Koop-Mehrertrag, Boss (frisst jede Startbeere am Boden) und Waschbär-Diebstahl an der Truhe gelten jetzt für alle drei gleich.
- Debuffs per Bot-Simulation (tools/balance, feste Zufallsfolgen, je 800-1200 Läufe bis Welle 20 + 400 volle Läufe) ausgeglichen. Freeze war mit Abstand am stärksten, Dornen und Blutung brachten fast nichts. Neu: Freeze 0,8 s (1), Gefroren-Bonus x1,2 (1,5); Dornenfessel 4 s (3), 30 % langsamer (20), 1,75 Schaden/s (1), Mitfessel-Radius 0,8 m (0,5); Bleeding 6,5 s (5), 3,2 Schaden/s (2), Tick 0,4 s (0,5). Ergebnis volle Läufe: Welle Ø 29,3 / 29,3 / 29,0, Level bei Welle 24: 34,9 / 34,6 / 34,5. Blaubeere hält bis Welle 20 noch etwas weniger Schaden ab (Freeze stoppt Angriffe, kürzer machen wirkt kaum).
- Flammenwerfer und Kohlmine liegen in der ersten Werkstatt (Level 5) als erste Ideen auf der Werkbank (2 Glühbirnen), danach als goldene Idee, bis gelernt. Wer sie gelernt hat, bekommt Chili- bzw. Kohlfelder in die Level-up-Hexfelder.

## Ernte pro Pflanze, Körner-MP, Flammenwerfer, Mühle (24.11.2026)
- Jedes Feld hat 6 Pflanzen. Reif: jeder Harkenschlag (Takt 1/3 s) erntet genau eine Pflanze, die Frucht fällt aus genau diesem Busch, der Busch vertrocknet. Chili braucht 2 Schläge je Pflanze. Danach wächst das Feld nach (Standard 8 s, Weizen 8 s, Kohl 12 s, Chili 16 s). Harken beschleunigt das Wachstum nicht mehr.
- Produktionsbonus (Nachbarn, Ausbau, Brunnen) und Doppelernte erhöhen die Chance auf doppelten Ertrag statt der Menge.
- XP: xp.perPlant (2) je geernteter Pflanze und Schlag, auf ihre Früchte verteilt. Jeder Schlag auf ein reifes Feld ist gleich viel wert.
- Körner-MP überhitzt nicht mehr, streut nur mit der Zeit mehr; Körner 1,6x größer, 2 Schaden. Flammenwerfer: Brandschaden je Stapel und Tick 0,5 -> 1. Mühle 3 -> 1,5 s. Mehlsäcke 2,3x größer, fliegen hörbar aus der Mühle neben den Spieler, dann einsammeln.
- Folge laut Bot-Sim: das Spiel ist leichter geworden (nur Schrotflinte: Welle 29 -> 36; Schrotflinte + Flammenwerfer 41, + Kohlmine 44 mit 50 % Siegen), vor allem durch den schnelleren Harken-Takt.

## Werkstatt-Karten (24.11.2026)
- Auf der Werkbank liegen nur Upgrades von Waffen, die man schon hat (inkl. Harke).
- Höchstens eine neue Waffe pro Werkstatt, immer auf dem goldenen Platz, kostet immer 2 Birnen.
- Jede Karte ist in der Farbe ihrer Waffe umrandet.
- Upgrade-Karte: oben Waffe (Icon + Name), darunter Upgrade-Name groß, großes Werte-Icon, unten nur die Wertänderung in Grün (z. B. −0,08 s, +1,3 m), nicht alt → neu.
- Waffen-Karte: Schild „Neue Waffe“, Bild, Name, Kurzbeschreibung, Werte im Raster.

## Eierschleuder (24.11.2026)
- Neue Waffe: Holz-Zwille mit Lederband, ein rohes Ei ist eingespannt (sichtbar). Munition = Eier aus dem Hühnergehege. Freischaltung wie Mehlsack/Spiegeleischleuder als neue Waffe in der Werkstatt, sobald ein Hühnergehege steht.
- Das Ei fliegt in flachem Bogen auf das Tier, das der Zielrichtung am nächsten ist (bis 30° daneben, bis 6,5 m), sonst auf volle Weite, und platzt beim Aufkommen: Explosionsschaden in 0,7 m Radius + Kohl-Gift (gleiche Werte wie die Kohlmine), aber schwefelgelb (Ring, Dotterfleck, Schalensplitter, gelbe Giftblasen, gelbe Schadenszahlen).
- Abklingzeit wie die Beeren-Schrotflinte (0,625 s). Upgrades: Schaden, Tempo, Radius (+0,1 m). Alle Werte unter skills.sling in balancing.yaml.
- Eier im Beutel werden beim Lernen zu Munition; Gebäude (Spiegeleierei) können weiter aus diesem Vorrat gefüttert werden.

## Feldkarten beim Level-up und Händler-Karten (24.11.2026, Basti Version 1)
- Level-up: jede Wahl ist eine dunkle Karte, das Hexfeld ragt oben heraus. Nur das Hexfeld kippt/spiegelt beim Drüberfahren.
- Leben steht als Herz-Plakette am Hexfeld. Darunter Name, dann 2 Zeilen Infos (links Icon, rechts Label und Wert): Anbaufeld Wachstum / Ernte / Ertrag, Gebäude Braucht / Macht / Dauer. Schaltet das Feld auf Stufe 3 etwas frei (Weizen → Mühle, Beeren → Saftpresse, Mühle → Bäckerei), steht das als goldenes viertes Feld „Ab Stufe 3“.
- Stufen 1 › 2 › 3 als Hex-Plaketten mit Wert: Anbaufeld „Doppelter Ertrag“ (tiles-Bonus), Gebäude „Tempo“, Brunnen „Doppelter Ertrag“ für alle Felder (cropBonus). Keine Stufe-Beschriftung, keine Kachel-Anzahl, kein Nachbar-Hinweis.
- Ganz unten der Haupteffekt als helle Karte: die Waffe, die das Feld versorgt (Beeren: Munition Schrotflinte + Debuff, Weizen: Körner-MP, Mühle: Mehlsack, Hühner: Eierschleuder, Spiegeleierei: Spiegeleischleuder), Brunnen: Bonus für alle Felder, sonst was die Ware gibt (XP, Leben).
- Handy hochkant: Karten nebeneinander zum Wischen; quer: drei kleine Karten.
- Händler: gleiche Karten in klein, Hexfeld in Waffenfarbe mit dem Werte-Symbol, Waffe als Plakette am Hexfeld, darunter Waffe, Upgrade-Name und Änderung. Neue Waffe / Brunnen: goldener Rand.
- Beschriftungen unter werkstatt.names in balancing.yaml.

## Waffe auf dem Rücken (24.11.2026)
- Die aktive Waffe hängt schräg auf dem Rücken, mittig fixiert (Griff oben an der rechten Schulter, Lauf zur anderen Hüfte), flach anliegend; sie dreht sich immer um ihre eigene Mitte.
- Leertaste (Handy: Schießen-Knopf) zieht sie über die Schulter nach vorne, erst die Harke (Linksklick / Ernten-Knopf) steckt sie wieder weg. Dauer jeweils player.drawTime = 0,1 s (zuerst 0,28 s, am 24.11.2026 abends auf 0,1 s verkürzt).
- Schießen bzw. Harken erst nach Animationsende. Ein Druck während der Animation wird gemerkt und danach ausgeführt (Tippen = genau 1 Schuss bzw. 1 Harkenschlag).
- Tab tauscht nur das Modell: die neue Waffe übernimmt den Stand der laufenden Animation (eigene Rückenlage je Waffe aus ihrer Form), der gemerkte Schuss kommt aus der neuen Waffe.

## Händler mit Holzwagen statt Werkstatt (24.11.2026)
- Der Shop öffnet nicht mehr alle 5 Level von selbst. Nach je 5 Wellen (merchant.everyWaves) kommt nach dem Wellenende, wenn die Tiere weglaufen, ein Händler mit einem mittelalterlichen Holzwagen vom Gartenrand (oben im Bild) bis kurz vor das erste Beet.
- Er ist beim Kommen und Gehen nicht ansprechbar, schiebt Spieler und Tiere weg und lässt sich nicht aufhalten.
- Angekommen geht ein goldener Lichtstreifen durch Händler und Wagen, die Plane über den Waren löst sich auf (Dissolve-Shader), die Farben werden satt (unterwegs blasser), goldene Funken und ein goldener Kreis (2 m) am Boden zeigen: handelsbereit.
- Wer in den 2-m-Kreis läuft, bekommt den Händlerscreen von links eingeblendet, das Spiel pausiert (Koop: wenn alle Lebenden dort sind). Inhalt wie die bisherige Werkstatt (Glühbirnen-Ideen, goldene Idee). Nach "Weiter" läuft die Restpause weiter; erneut öffnen erst nach Weggehen und Wiederkommen.
- Die Pause nach einer Händlerwelle = Anfahrt + 15 s Handelszeit (merchant.stay). Danach dreht er um und geht zügig zurück an den Rand, die Plane kommt wieder.
- Beim Auftauchen: Glöckchen (Handglocke, keine Kirchenglocke) + kurze Einblendung "Der Händler kommt!". Unterwegs quietschen die Räder, Staub wirbelt hinter ihm auf.
- Modell: prozedural in Three.js (classic/src/view/merchant.ts), Low Poly, je Material zu einem Mesh zusammengefasst, unter 10.000 Dreiecke.

## Spielfigur = Tier (24.11.2026)
- Kein Mensch mehr: Classic nutzt denselben Charakter-Editor wie das Hof-Spiel (Waschbär, Roter Panda, Fuchs, Hund, Katze, je 5 Fellvarianten, Latzhose, Hüte, Brillen, Schmuck).
- Name = Vorname + Nachname aus Bastis Namenslisten, beide einzeln würfel- oder wählbar.
- Alte Classic-Figuren (Mensch) werden beim ersten Start zu einem zufälligen Tier, der Name bleibt.
- Waffe auf dem Rücken, Werkzeuge je Feld und alle Hand-Animationen laufen über dieselben Gelenke (Torso/Arme) wie vorher.

## Cheat-Optionen (24.11.2026)
- Optionen (Hauptmenü) und Pause haben den Knopf „Cheat-Optionen“: Level, Welle, Waffen freischalten, Schalter „All fields unlocked“.
- Aus dem Hauptmenü sind es Startwerte für das nächste Solo-Spiel (gespeichert, greifen nach der Startfeld-Wahl). Aus der Pause ändern sie das laufende Solo-Spiel: Level sofort, Waffen sofort (mit `cheats.ammo` Munition), Welle beim Zurück.
- „All fields unlocked“: im Spiel erscheint oben rechts ein Hammer. Er pausiert und öffnet die Bauansicht von oben mit einer Leiste aller Felder und Gebäude (PC unten, Handy rechts, scrollbar). Ein Klick setzt das gewählte Feld (frei = neu, gleiche Art = nächste Stufe bis 3, andere Art = ersetzt), ohne Stufen-, Ketten- oder Levelgrenzen. Werkzeuge Abreißen und Abstufen. Der Haken bringt zurück ins Spiel.
- Die Kamera rahmt den Garten nur im freien Teil des Bildschirms, die Leiste verdeckt nie ein Feld.
- Nur Solo (im Koop ausgeblendet).

## HP- und XP-Kugeln am PC (24.11.2026)
- Am PC zeigen zwei Kugeln wie bei Path of Exile / Diablo Leben (rot, unten links) und Erfahrung (goldgelb, unten rechts). Keine Zahlen, nur die Füllhöhe. Die Levelzahl sitzt als kleines Abzeichen oben auf der XP-Kugel.
- Die Grafik ist vorgerendert (`tools/orbs/render_orbs.py`): leere Glaskugel, Flüssigkeit als ganze Kugel (milchig, Gold mit Schwebeteilchen) und darüber Glanz, Unebenheiten, ein Ring aus geflochtenen Ästen und Dornenranken, die die Kugel am äußeren Rand etwas verdecken. Im Spiel wird nur die Flüssigkeit auf die Füllhöhe zugeschnitten, mit leicht schwappender Oberfläche.
- Handy bleibt unverändert (Balken oben links).

### Händler alle 4 Level + Neu würfeln (24.11.2026)
- Der Händler kommt nicht mehr nach je 5 Wellen, sondern alle 4 Level (merchant.everyLevels): Ist seit dem letzten Besuch eine neue 4er-Stufe erreicht (Level 4, 8, 12 ...), kommt er am Ende der laufenden Welle. Mehrere Stufen auf einmal = ein Besuch.
- Neu-würfeln-Knopf (Würfel + Preis) neben "Weiter": ersetzt alle noch nicht gekauften Karten. Kostet erst 1 Idee, jedes weitere Mal 1 mehr (rerollCost/rerollStep); pro Händlerbesuch wieder ab 1. Gekaufte Karten bleiben liegen.

## PC-Steuerung mit 10 Waffenplätzen (24.11.2026)
- Leertaste = Ernten/Harke (halten = weiter ernten). Linksklick feuert die gewählte Primärwaffe, Rechtsklick die gewählte Sekundärwaffe. Tab und Schießen per Leertaste fallen weg.
- Waffenleiste unten mittig: 10 Plätze in 2 Gruppen à 5. Plätze 1-5 Primärwaffen, 6-0 Sekundärwaffen. Welche Waffe in welche Gruppe gehört, steht in balancing.yaml `weaponSlots.primary/secondary` (primär: Beerengewehr, Armbrust, Körner-MP, Flammenwerfer, Citrateaser; sekundär: Kohlmine, Mehlsack, Eierschleuder, Spiegeleischleuder, Preiselbeere). Gelernte Waffen füllen ihre Gruppe in Lernreihenfolge, ist eine voll, rutscht die Waffe in die andere.
- Tasten 1-0 wählen den Platz, Q = nächste Primärwaffe, E = nächste Sekundärwaffe, R = Beere der Schrotflinte (vorher Q), T = Testmodus-Menü (vorher E).
- Alt blendet die Tasten unter den Plätzen und je eine Maus (links/rechts) neben den Gruppen ein und aus. Standard aus, wird gemerkt.
- Alle Tasten lassen sich auf der Steuerungsseite (PC) ändern: Taste anklicken, neue Taste drücken (Esc = abbrechen). Belegte Tasten tauschen. Knopf "Standard" setzt zurück.
- weaponSlots.max 4 -> 10. Handy unverändert.

## Spielstände (24.11.2026)
- Basti: "Ich möchte Spielstand nicht immer neustarten müssen." Lokal im Browser, die letzten 3 Läufe werden behalten.
- Gespeichert wird der komplette Spielzustand (auch laufende Welle, Gegner, Händler) bei jeder neuen Welle, alle 30 s (`save.autosave`), beim Pausieren, über "Speichern" im Pausemenü, beim Verlassen und beim Schließen des Tabs.
- Hauptmenü: "Weiterspielen" (neuester Stand, mit Welle/Level/Zeit), "Neues Spiel", "Spielstände" (Liste, Löschen mit zweitem Tippen).
- Nur normale Solo-Spiele (kein Testmodus, kein Waffentest, kein Koop). Game over löscht den Stand. Geladen wird immer mit der aktuellen balancing.yaml.

## Performance statt Kleinigkeiten (25.11.2026)
- Basti: alles darf sich ändern, wenn es spürbar Leistung bringt. Nur die Gegnerzahl bleibt.
- Tiere low poly mit gebackener Fell-Textur, Umriss im Material (keine zweite Hülle), Schatten von einer Ultra-Low-Poly-Variante.
- Lebensbalken nur bei verletzten Tieren. Höchstens 8 Leichen gleichzeitig, der Rest verpufft.
- Früchte verschmelzen ab 3 (vorher 5), schneller und aus 1,5 m Umkreis, auch feldübergreifend. 4 Stufen (1/3/9/27).
- Analyse und Messwerte: docs/design-kosten.md.
- Alle Tiere vorgebacken (Basti 25.11.2026): Bewegungen als Textur, eine Zeichnung pro Tierart. Kopf-Umschauen, Ohrenzucken und nachschwingender Schwanz fallen dafür weg.

## Erbsenstart, Werkbank-Forschung und Techtree (25.11.2026)
- Fortschritt läuft über die Werkbank statt über XP (`progression: research`, `progression: xp` = alter Ablauf). XP und Level werden nur noch gezählt, schalten aber nichts frei: keine Levelwahl, keine Startwahl, kein Händler.
- Start: Truhe, Erbsenfeld (`arena.startField`, Platz [1,0]), Werkbank auf Platz [0,-1] (`research.bench.slot`, Radius 0.75 m, blockt Spieler). Startwaffe Erbsenpistole mit `research.startShots` Schuss je Spieler (26.11.2026: 20).
- Neue Pflanze Erbse (Erbsenfeld, Intervall 8 s). Gegner lassen Erbsen statt Beeren fallen (`research.dropFruit`). Neue Waffen: Erbsenpistole `pea` (26.11.2026: 20 Schaden, 7 m, 0.65 s, 3 Erbsen/Schuss), Schrotflinte `wshot` (7 Weizenkörner im 40°-Kegel, 2.5 Schaden je Korn, 6 m, Munition Weizen), Steinkohle `wall` (Pfosten aus 2 Kohl, siehe unten). Körner-MP heißt jetzt Maschinenpistole, die Schrotflinte heißt Beerengewehr und verschießt nur noch Blaubeeren (`skills.blue.ammo`).
- Forschen: An die Werkbank laufen öffnet den Techtree (Spiel pausiert). Idee wählen, dann mit gehaltener Harke an der Werkbank arbeiten (Spieler steht im Kreis von 1.6 m, Waffe wird weggesteckt). Fortschritt pro Idee bleibt beim Wechseln erhalten. Ist die Idee fertig, öffnet die nächste Berührung das Abholfenster: Feld = sofort platzieren (wie früher beim Levelaufstieg), Waffe = alle Spieler lernen sie mit 10 Schuss (`weaponShots`), Forschungstempo = +25 % Tempo. Danach öffnet sich wieder der Techtree.
- Kosten: `baseTime (26.11.2026: 15 s) x 1.2^erforschte Ideen / 1.25^Tempostufe x Spieler^coopExponent` (coopExponent 0). Mehrere Spieler an der Bank arbeiten gleichzeitig (Arbeit addiert sich). Forschungstempo zählt als Idee (`speedCounts`) und kann beliebig oft erforscht werden.
- Baum (17 Knoten, `research.nodes`): Segment 1 = Erbse (Start), Weizen -> Schrotflinte/Maschinenpistole, Kohl -> Kohlmine/Steinkohle. Segment 2 (Chili -> Flammenwerfer, Zitrone -> Citrateaser) öffnet bei 1 Feld + 1 Waffe aus Segment 1. Segment 3 (Blaubeere -> Beerengewehr, Spargel -> Armbrust) öffnet bei 1 Waffe aus Segment 2. Jede Waffe braucht ihr Feld.
- Felder: jede Feldart nur einmal (`fields.unique`), kein Stapeln (`fields.stacking: false`). Ein Feld auf Steinkohle-Pfosten entfernt die Pfosten.
- Kohlminen: Abstand mindestens 2 x Minengröße (0.18 m) statt fester Lücke, auch auf Feldern erlaubt (`skills.cab.onFields`).
- Steinkohle: legt beim Laufen automatisch Pfosten (Abstand 0.6 m, 0.25 m hinter dem Spieler), 30 HP, höchstens 200. Pfosten unter 1 m Abstand verbinden sich zu einer Wand. Gegner (außer Kröten) weichen aus; wer festsitzt (0.8 s) oder die Wand direkt vor sich hat (3 m), greift sie an. Zerstörte Pfosten verschwinden.
- Waffen gibt es nur noch über den Techtree (Testmodus: research.next / research.all / research.speed).

## Werkbank-Techtree: Koop, Spielstände, Tutorial, Balancing (26.11.2026)
- **Koop:** Alle neuen Zustände laufen über die Binär-Deltas. `rs`, `rd`, `bn` und der private Teil `m.ro` sind Skalare (nur bei Änderung), der Fortschritt `rp` geht als ganze Promille (1–2 Byte statt 9 je Knoten), `bw` steht hinten in den Spieler-Spalten, die Mauer `wl` ist eine Tabelle wie Minen und Mehlwolken (ein Pfosten kostet einmal Bytes, danach nur noch Treffer). Die Vorhersage des Gastes kennt die Werkbank als festen Kreis (`bn`), der Gast läuft also nicht erst hinein und wird zurückgesetzt. Hat ein Mitspieler das Abhol-Popup offen (Spiel pausiert), sehen die anderen oben klein eine Glühbirne mit seinem Namen in seiner Farbe.
- **Abbruch beim Platzieren:** Fällt ein Spieler beim Platzieren eines erforschten Feldes aus (Verbindung weg, Spiel verlassen, Spielstand geladen), geht das Feld nicht verloren: es wartet an der Werkbank (`rsPend`) und geht beim nächsten Berühren der Werkbank in den Platzier-Modus (für wen auch immer zuerst kommt). Das Spiel läuft solange weiter statt bis zu 30 s auf den Abwesenden zu warten. Popup/Panel eines Ausgefallenen werden geschlossen (eine fertige Idee bleibt fertig an der Werkbank).
- **Spielstände (Version 2):** Gespeichert wird der ganze Sim-Zustand wie bisher, neu also Forschung (`rs`), Mauer (`walls`), `rsLvl`, `rsPend`, `benchSlot` und je Spieler `rsUi`, `rsLock`, `rsPlace`, `benchWork`. Die Nachschlagetabellen der Mauer (Raster, Verbindungen, Umriss) werden nicht gespeichert, sondern nach dem Laden neu gebaut. Nach dem Laden ist kein Forschungsfenster offen; ein laufendes Feld-Platzieren wird wie ein Abbruch behandelt (Feld wartet an der Werkbank).
- **Alte Spielstände (Version 1, Beeren-Start, XP-Ablauf) laufen als Forschungsspiel weiter** (Entscheidung): Alles Vorhandene bleibt (Felder inkl. Stufen, Gebäude, Waffen mit Upgrades). Im Techtree gelten jede Feldart im Garten und jede gelernte Waffe als erforscht (sie zählen für den Preis der nächsten Idee mit), jeder Spieler bekommt die Erbsenpistole, ein fehlendes Erbsenfeld wartet an der Werkbank. Die Werkbank steht auf ihrem festen Platz; ein Feld dort zieht auf den nächsten freien Gartenplatz um. Offene Level-up-Karten, Startwahl und Händler werden geschlossen. Grund: Der XP-Ablauf hängt am globalen Schalter `progression` (UI, Händler, Karten); ein Spielstand mit eigenem Schalter hätte zwei Spielarten gleichzeitig im Client gebraucht. Kleine Unschärfe: Brombeeren/Preiselbeeren alter Stände sind keine Munition mehr für das Beerengewehr (es schießt nur noch Blaubeeren).
- **Tutorial:** Im Forschungsablauf führt es durch den neuen Start: Erbsen ernten (Aktion halten) → mit der Erbsenpistole schießen → zur Werkbank → Idee wählen → an der Werkbank hämmern (Aktion halten) → fertige Idee abholen → Hinweis, dass F bzw. die Glühbirne den Techtree jederzeit öffnet. Die Schritte werden am Spielzustand erkannt (nicht an Tasten), deshalb gibt es sie jetzt auch am Handy (nur die Hinweise oben, ohne Erklärkarten und ohne „Tutorial überspringen“, abschaltbar in den Optionen). Texte mit PC- und Handy-Wortlaut in `tutorial:` (`rs…`, `…Touch`). Der alte XP-Ablauf behält sein Tutorial.
- **Cheats (Optionen → Cheats, im laufenden Solospiel):** Forschung „+1“ (aktuelle oder erste verfügbare Idee sofort fertig), „∞“ (alles erforschen, Felder auf die nächsten freien Plätze), Forschungstempo ±. Waffen-Schalter inkl. Schrotflinte, Steinkohle, Beerengewehr; eine per Cheat gelernte Waffe gilt im Techtree als erforscht. Level bleibt einstellbar (zählt im Forschungsablauf nur noch für den Boss-Zeitpunkt).
- **Kleinkram:** Hauptschleife mit `dt >= 0` (nach dem Vorwärmen kam einmal ein negatives dt), Fertigstellen spielt nur noch einen Sound (Knopf: `ui.ideaClaim`, der zusätzliche `ui.rarity` aus der Sim ist weg), Wellen-Countdown über 99:59 wird nicht angezeigt (nur bei Testmanipulation aufgetreten), Werkbank-Staub wärmer grau statt bläulich-weiß.
- **Forschungstempo-Regel (geprüft):** Jede Stufe zählt als erforschte Idee (+20 % Bedarf) und bringt +25 % Tempo: netto ×1,25/1,2 = **+4,2 % je Stufe** (> 1, das Tempo überholt den Mehrbedarf leicht, wie gewollt). Die Stufe selbst kostet aber eine ganze Idee: sie rechnet sich erst, wenn danach noch mindestens ca. 10 Ideen erforscht werden (0,042 × Summe der restlichen Kosten ≥ Preis der Stufe, mit +20 % je Idee: 1,2^R ≥ 6). Im Bot ändert sie die erreichte Welle nicht (16 mit und ohne Tempo). Würde Tempo nicht als Idee zählen (`speedCounts: false`), wäre es netto +25 % je Stufe und rechnete sich schon ab 4 offenen Ideen.
- **Mauer-Leistung:** Gemessen (Node, 260 Gegner, 200 Pfosten im Ring um den Garten): Mauer kostet ca. +0,8 ms je Tick, davon `wallCollide` ca. 0,7 ms. Neu: Umriss aller Pfosten, Gegner weit weg davon fragen das Raster gar nicht ab. Bei einer Ringmauer bringt das wenig (alle Gegner liegen im Umriss); kleineres Suchfeld brachte nichts Messbares und blieb weg.

### Balancing Erbsenstart (Bot, 26.11.2026)
Bot (`tools/balance`, 24 Läufe, `seed 1`, 1 Spieler) nach den Bot-Korrekturen: ohne Munition geht er jetzt ernten (vorher hämmerte er mit leerer Pistole an der Werkbank), Tiere am Garten werden vor dem Ernten beschossen, zwischen den Kämpfen werden reife Munitionsfelder bis 30 Schuss geerntet, dann geforscht; Waffe mit Munition für mindestens 4 Schuss, Massenwaffen zuerst; Forschungsreihenfolge: Waffe für eine Munitionsart ohne Waffe > neues Feld > Forschungstempo (etwa jede 3. Idee, solange ≥ 4 Ideen offen) > Steinkohle > zweite Waffe derselben Munition. Neu in der Ausgabe: Zeitanteile je Tätigkeit (`act`), Welle je erforschter Idee (`rsAt`), Schalter `rsSpeed`, `dmgMul` (Was-wäre-wenn).

| Stand | Welle Median (Ø) | 10–90 % | ohne Munition | Kohlfeld / Kohlmine erforscht in Welle |
|---|---|---|---|---|
| P1 (Werte + alter Bot) | 9 (8,9) | 7–11 | 94 % | – |
| P1-Werte, neuer Bot | 16 (15,5) | 15–16 | 33 % | 13 / 15 |
| **neu: baseTime 15, startShots 20, Erbsenpistole 20 Schaden** | **16 (15,7)** | 15–16 | **26 %** | **6 / 10** |
| neu, ohne Forschungstempo | 16 (16,0) | 15–17 | 25 % | 3 / 6 |
| neu, baseTime 10 | 16 (15,8) | 15–16 | 25 % | 3 / 5 |
| XP-Ablauf mit heutigen Regeln (`progression: xp`) | 24 (25,9) | 19–35 | 22 % | – |
| vor dem Techtree (Commit c5049f9, alter Bot) | 43 (39,5), 25 % Siege | 28–48 | 5 % | – |

Was-wäre-wenn (16 Läufe, neue Werte; nur Messung, nichts davon eingestellt): alles sofort erforscht 18, Schaden aller Waffen ×2 16, Feld-Leben ×3 17, Spieler-Leben ×2 16, doppelter Feldertrag 15, ohne Boss 18.

**Ergebnis:** Der Erbsenstart selbst ist jetzt nicht mehr das Problem (Munitionsnot 94 % → 26 %, zweite und dritte Waffe kommen früher). Das Ziel „Welle 35–45 wie früher“ ist mit den freigegebenen Stellschrauben (Pistole, Startmunition, Forschungszeit, Bot) **nicht erreichbar**: Jede Variante endet in Welle 15–18, selbst mit sofort allem erforscht oder doppeltem Schaden. Grund ist das fehlende Wachstum: ohne Upgrades und mit jeder Feldart nur einmal bleiben Feuerkraft, Munition und Garten-Leben nach dem letzten Techtree-Knoten gleich, während Gegnerzahl und -leben weiter steigen. In Welle 15–17 kommen der erste Boss (Level 25) und die erste Nacht dazu; Frösche sammeln sich auf dem Erbsen-Startfeld neben der Werkbank und vergiften den forschenden Spieler. Der XP-Ablauf hatte dafür Level-up-Upgrades, Feldstufen und den Händler. Vorschlag an Basti (nicht umgesetzt): eine wachsende Stellschraube im Techtree, z. B. wiederholbare Reihen wie das Forschungstempo („Waffenschaden +x %“, „Feld-Leben +x %“) oder Waffen-Upgrades als Knoten; außerdem den Boss im Forschungsablauf an die Welle statt ans Level binden.

## Techtree in Einzelbäumen pro Frucht, Mehlsäcke (26.11.2026)
- **Ein kleiner Baum pro Frucht** (Erbse, Weizen, Kohl, Chili, Zitrone, Blaubeere, Aspik), oben als Frucht-Reiter (Fortschritt erforscht/gesamt, Ring für die laufende Idee, Punkt wenn etwas wählbar ist). Gesperrte Bäume (Segment noch zu) zeigen ein Schloss. Forschungstempo sitzt als eigener Knopf oben rechts. Tasten 1–9 wechseln den Reiter.
- **Weizenbaum:** Getreidefeld → Maschinenpistole (Schaden, Reichweite, Feuerdauer) · Mühle → Mehlsäcke (Leben, Selbstreparatur, Kosten) und Bäckerei · Schrotflinte (Schaden, Schrot, Durchschlag). Die Schrotflinte bleibt als dritter Ast, weil ihr Feld Weizen ist. Die anderen Bäume folgen demselben Muster: Feld → Waffe(n) → Upgrades, Gebäude wo es Rezepte gibt.
- **Upgrades:** gleiche Upgrades hintereinander (meist 5 Stufen), verschiedene parallel. Eine Stufe kostet `upgradeCost` (0,5) × Grundkosten × (1 + `upgradeGrowth` 0,25)^(Stufe−1) und zählt nur `upgradeCount` (0,25) Ideen für die Kostensteigerung. Upgrades gelten fürs ganze Team, auch für später beitretende Spieler.
- **Mehlsäcke ersetzen den Mehlstaub-Angriff** (Waffe `sack`, Munition Mehl, braucht die Mühle). Mit gezogener Waffe zeigt ein Geist (weiß/rot) die Kante vor dem Spieler; Schießen legt drei Säcke übereinander auf die ganze Feldseite (10 Mehl). Nur Kanten bebauter Kacheln (Feld, Gebäude, Truhe, Werkbank), deren andere Seite frei ist; wird dort angebaut, verschwinden die Säcke.
- Säcke halten alle Gegner auf außer Frösche (hüpfen) und Eichhörnchen im Baum; fliehende oder abziehende Tiere kommen durch, damit sie nicht festhängen. Blockierte Tiere fressen den Stapel an (100 Leben, Lagen verschwinden bei 2/3 und 1/3). Spieler laufen durch.
- Upgrades Mehlsäcke: +20 Leben (5×), Selbstreparatur +5/min (5×), Kosten −1 Mehl (5×). Steinkohle-Mauer: +10 Leben je Stufe.
- Bäckerei braucht im Forschungsmodus nur Mehl (`research.buildingNeeds`), weil es keinen Brunnen-Ast gibt.
- **Bot:** wählt er Felder und Waffen zuerst, bleibt der Median bei Welle 16; nimmt er Upgrades zuerst, fällt er auf 8–9 (Munition wird knapp). Die offene Balancing-Frage aus „Balancing Erbsenstart“ ist damit nicht gelöst.
- **Nachtrag (Basti, 26.11.2026):** Baum von oben nach unten, Start mittig oben, Äste nach links/Mitte/rechts (kurze Verbindungen), Upgrade-Ketten als Spalten nach unten. Linien rechtwinklig mit leicht gerundeten Ecken. Mehlsäcke stumpfer (kissenförmig, nicht spitz).

## Feld-Upgrades, Truhe als Verlustbedingung, Myzel-XP und Myzellen (26.11.2026)
- **Feld-Upgrades (Zykluszeit):** jeder Fruchtbaum hat direkt unter dem Feld eine Kette „Zykluszeit“ mit 5 Stufen. Jede Stufe multipliziert Wachstum und Erntedauer mit 0,8 (`fields.upgrade.factor`), multiplikativ, also nie 0. Der Ertrag pro Zyklus bleibt gleich. Gilt für alle Felder dieser Frucht und auch für die Autoernte der Myzellen.
- **Feste Forschungszeiten** (`research.times`): neue Waffe 16 s, neues Feld 24 s, Verarbeitungsgebäude 30 s, Waffen-Upgrade 8 s + 4 s pro schon erforschter Upgrade-Stufe derselben Waffe (über alle ihre Upgrade-Arten), Feld-Upgrade 10 s + 5 s pro Stufe. Die Zeiten werden durch das Forschungstempo (Stufe) geteilt.
- **Forschungstempo-Knoten raus:** das Charakterlevel erhöht jetzt das Tempo (+5 % pro Stufe, `research.levelSpeed`).
- **Tiere stehlen nicht mehr, sie greifen die Truhe an.** Waschbären und Pandas gehen direkt zur Truhe; alle anderen Tiere erst, wenn kein Feld mehr Leben hat. Truhe auf 0 = verloren (zerstörte Felder allein nicht mehr). Die Truhe hat 400 Leben, heilt 2/s von selbst und 20/s je Spieler, der an ihr arbeitet (Ernte-Aktion halten). Lebensbalken über der Truhe.
- **Samen-Suche:** jeder Baum außer dem Startbaum (Erbse) ist am Anfang zu. Ist die Truhe heil, wird beim Arbeiten an ihr nach Samen gesucht: 10 s + 10 s pro schon gefundenem Baum. Welcher Baum aufgeht, wählt man im Techtree auf dem gesperrten Reiter (Knopf „Samen“); sonst der nächste gesperrte. Die Suche läuft erst, wenn die Truhe voll ist.
- **Myzel-XP:** getötete Tiere lassen leuchtende gelb-lila Kugeln fallen, die zum nahen Spieler fliegen (nach 40 s fliegen sie von selbst). Ernten gibt im Forschungsspiel kein XP mehr. Stufe und XP sind wieder an der XP-Kugel (PC unten rechts) bzw. der XP-Leiste (Handy); die Werkbank zeigt ihren Fortschritt nur noch am Schild.
- **Stufenaufstieg:** +5 max. Leben (`xp.hpPerLevel`), +5 % Forschungstempo, alle 3 Stufen eine Myzelle. Die Stufe gilt fürs ganze Team.
- **Myzellen:** beim Freischalten Ton und Funken um den Spieler, dann die Draufsicht wie beim Feldbau. Jedes Erntefeld zeigt in seiner Ecke 5 Plätze als Kugeln (schwarzer Umriss, leer dunkel, besetzt gelb-lila leuchtend). Nicht in Werkbank, Truhe, Gebäude oder Bäume. Der Spieler, der die Stufe erreicht hat, setzt sie.
- **Autoernte:** ein reifes Feld mit Myzellen erntet sich Pflanze für Pflanze selbst: ganze Ernte 30/20/15/12/10 s bei 1–5 Myzellen (`mycel.times`), also z. B. 6 Pflanzen in 12 s = alle 2 s eine. Vor jeder Frucht trifft ein gelber Blitz mit lila Schein die Pflanze für 0,5 s, dann ploppt die Frucht heraus. Felder mit Myzellen schimmern lila-gelb, stärker mit mehr Myzellen.
- Alte Spielstände: gefundene Bäume = alle, in denen schon etwas erforscht ist; Truhe voll; Myzellen für die erreichte Stufe warten aufs Setzen.
- **Bot (je 20 Läufe):** Median Welle 15 (vorher 16). Verloren wird jeweils in einer einzigen Welle: die Truhe fällt von ~300 auf 0. Mehr Truhenleben (1000 / 2500) bringt nur Welle 17 / 18, weniger Plätze an der Truhe Welle 17. Es fehlt also Feuerkraft (Munition fehlt ~50 % der Kampfzeit), nicht Truhenleben. Die offene Frage (Welle 43 → 16) bleibt.

## Startwerte der Waffen angehoben (26.11.2026, Basti)

Basti: „Initiale Waffenwerte alle etwas anheben, außer Harke. Mehr Schaden, geringerer Cooldown. Zitronenstab deutlich stärker, zu Beginn mehr Ziele und Reichweite. Erbsenpistole zu Beginn mit 1 Durchschuss und vollem Durchschussschaden.“

- **Alle Waffen außer Harke, Spiegeleischleuder (Köder), Steinkohle und Mehlsäcke (Barrieren):** Schaden +25 %, Abklingzeit −15 % (gerundet). Erbsenpistole 25 / 0,55 s, Maschinenpistole 2,5 / 0,085 s, Schrotflinte 3,1 / 0,6 s, Kohlmine 6,25 / 0,425 s, Flammenwerfer 1,25 + Brand 1,25 / 0,105 s, Beerengewehr 3,5 / 0,53 s, Armbrust 19 / 0,64 s, Eierschleuder 12,5 / 0,53 s, Mehlwolke 37,5 / 0,34 s, Preiselbeere 6,25 / 0,53 s. Die Upgrades bleiben gleich (sie rechnen auf den neuen Grundwerten).
- **Citrateaser (Zitronenstab):** Schaden 20 → 30 (+50 %), Abklingzeit 1,0 → 0,8 s, Flugweite 6 → 8 m (Kugel 3,5 → 4,5 m/s, damit sie nicht länger unterwegs ist), Sprungweite des Kettenblitzes 2,5 → 3,5 m, **2 Kettenziele schon ohne Upgrade** (`skills.lemon.chains`, das Upgrade gibt weiter +1 je Stufe, also bis 7). Optik: größere, hellere Kugel mit äußerem Schein und 8 Bögen, sie knistert im Flug (kurze Blitze zum Boden), Treffer = dicker gelb-weißer Blitz mit doppeltem Nachschlag, Lichtring und Brandfleck an jedem Ziel, Mündungsblitz am Stab, mehr Kamerawackeln. Nur additive Partikel/Decals, keine Lichter (Shader-Vorwärmregel).
- **Erbsenpistole:** fliegt durch 1 Tier und trifft dahinter noch eins, mit vollem Schaden (`skills.pea.pierce: 1`, `pierceFactor: 1`).
- **Bot (48 Läufe, seed 1):** Median Welle 15 → **19** (10–90 %: 11–17 → 18–20), Munition fehlt 49 % → 19 % der Kampfzeit, Tode 11,6 → 7,8, Kills 333 → 654. Der Bot kommt dabei noch nicht bis zum Zitronenbaum (Segment 2), die Messung zeigt also vor allem Erbsenpistole + Maschinenpistole.

## Dünger, Kompostierer, Wildpilze, Truhen-Ausbau (27.11.2026, Basti)

Basti: „Das Scaling der Zeiten nach hinten abflachen, glatte Werte ohne Kommastellen. Freischalten durch Truhe ausbauen. Truhe kann nur repariert werden (keine Selbstheilung). Eine kleine Leiste erhöht mit jedem Mal die HP der Truhe um 25 % (additiv). Für neue Trees braucht es Dünger. Im ersten Tree schaltet man den Kompostierer frei, dort wählt man einen Dünger für eine Pflanze (mehr Ertrag); Dünger ist Voraussetzung für den neuen Baum. Jeder Dünger braucht andere Pilze, die am äußeren Bereich aufploppen. Coolere Waffen brauchen seltenere Pilze.“

- **Zeiten (ganze Sekunden, flachen ab):** Waffen-Upgrade je Stufe derselben Waffe 8, 12, 16, 20, 24, 28, 32, 35, 38, 40, 42, 44, 46, 48, 50 s (`research.times.upgradeList`, vorher 8 + 4 je Stufe ohne Ende). Feld-Upgrade 10, 15, 20, 23, 25 s (`fieldUpList`). Dünger 10, 15, 20, 23, 25 s (`compost.times`). Truhen-Ausbau 20, 30, 40, 45, 50, 55, 60 s, danach bleibt es bei 60 s (`chest.upgrade.times`). Kompostierer erforschen 20 s.
- **Samen-Suche an der Truhe ist raus.** Die Truhe heilt nicht mehr von selbst (`chest.regen: 0`), nur Arbeit repariert sie. Ist sie heil, füllt Arbeit die Ausbau-Leiste; jede volle Leiste gibt +25 % der Grundleben (400 → 500 → 600 ...), ohne Obergrenze. Die Leiste erscheint als kleiner Chip über der Truhe, wenn man daneben steht oder daran arbeitet.
- **Kompostierer:** Gebäude im Erbsenbaum (`b_compost`), wird wie ein Feld gesetzt. Läuft man darauf, öffnet sich die Forschung auf dem neuen Reiter „Dünger“: eine Karte je Pflanze mit Stufe, Ertrag, Pilzen (Vorrat / Bedarf) und Zeit. Antippen wählt den Dünger, danach hält man am Kompostierer die Ernte-Aktion. Ohne Wahl arbeitet er am nächsten gesperrten Baum. Über dem Kompostierer zeigt ein Chip Pflanze, Pilze und Fortschritt.
- **Dünger:** je Pflanze 5 Stufen. Stufe 1 öffnet den Baum der Pflanze (Samen wächst, Beet baubar), jede Stufe gibt +20 % Ertrag auf alle Felder dieser Pflanze (als Chance auf doppelte Ernte, `compost.yield`). Der Erbsenbaum ist von Anfang an offen, sein Dünger bringt nur Ertrag. Jede Stufe kostet dieselben Pilze noch einmal.
- **Rezepte (`compost.recipes`), seltenere Pilze für die späteren, stärkeren Waffen:** Erbsen 3 Wiesenchampignon · Weizen 3 Wiesenchampignon + 2 Steinpilz · Kohl 3 Steinpilz + 2 Pfifferling · Chili 3 Fliegenpilz + 2 Pfifferling · Zitrone 3 Tintling + 1 Glimmerling · Blaubeere 3 Lilakappe + 2 Krakenpilz · Spargel 2 Glotzschleimling + 1 Sternmorchel.
- **Wildpilze:** 10 Arten in 4 Seltenheiten (`mushrooms.kinds`, Gewichte 10 / 5 / 2,5 / 1,2). Gewöhnlich: Wiesenchampignon, Steinpilz, Pfifferling (schlicht). Ungewöhnlich: Fliegenpilz, Tintling, Lilakappe. Selten: Glimmerling (leuchtet türkis), Krakenpilz (rote Tentakel). Episch: Glotzschleimling (grüner Schleim mit Augen), Sternmorchel (leuchtende Sternkappe). Sie ploppen im Ring 10,5–14 m um die Mitte auf (alle 6 s einer, höchstens 16, 6 zum Start), bleiben 120 s und werden mit dem Harkenschlag geerntet wie Pflanzen. Ist der Ring voll, welkt der älteste, damit seltene nachkommen. Die Pilze liegen im gemeinsamen Vorrat des Teams (Anzeige rechts unter den Früchten) und können später für anderes genutzt werden.
- **Interpretationen:** Pilzvorrat und Dünger gelten fürs ganze Team. Kompostieren wird nicht durch die Stufe beschleunigt (feste ganze Sekunden). Truhen-Ausbau hat keine Obergrenze. Alte Spielstände: schon gefundene Bäume bekommen Dünger Stufe 1, Truhe startet bei Ausbau 0.
- **Koop / Spielstände:** Pilze, Vorrat, Dünger und Truhenstufe laufen über den Snapshot (`sh`, `sm`, `fe`, `cv`), Spielstand Version 4 mit Migration. Tests: `tools/save/duenger-test.ts`, `tools/coop/research-net.ts`. Vorschau der Modelle: `/classic/pilze.html`.
- **Bot (40 Läufe, seed 1):** Median Welle 21 wie vorher (Schnitt 20,7 → 21,1). Der Bot baut die Truhe etwa alle 4 Wellen aus und holt Pilze nur zwischen den Kämpfen. Neue Bäume kommen bei ihm dadurch später (Weizenfeld Welle 6 → 10, Kohlfeld Welle 13 → ~19). Stellschrauben, falls das im Spiel zu zäh ist: `mushrooms.interval`, `mushrooms.start`, Rezeptmengen, Forschungszeit des Kompostierers.

## Pilzwesen statt Tiere als Gegner (28.11.2026, Basti)

Basti: „Bitte ein Prompt für spannende Pilzwesen, zu Story und Thema passend und dem Qualitätsanspruch. Mit Fable anschließend ausführen.“ Prompt: `Pilzwesen-Prompt.md`.

- **Entscheidung:** Die Pilzwesen sind die Gegner (Geschichte: aus den lila leuchtenden Rissen wächst das Myzel, es will alles zu einem machen; die Spielfigur ist selbst ein Tier). Sie übernehmen die Rollen der bisherigen Tiere eins zu eins. Verhalten, Werte, Wellen, Netcode und Spielstände bleiben unverändert, nur Aussehen und Bewegung sind neu. Zurück zu den Tieren: `enemies.look: animals`.
- **Kein Horror:** keine Zähne, kein Blut. Die Wesen sind freundlich und zudringlich (offene Arme, große Augen). Besiegt fallen sie in sich zusammen wie ein alter Bovist, mit einer Sporenwolke in ihrer Farbe.
- **Jedes Wesen hat eine eigene Grundform, Leitfarbe, Muster und Bewegung:**
  - **Umärmling** (statt Waschbär): Glocke mit Gesicht, Magenta mit gelben Flecken, T-Form durch weit offene Nudelarme. Watschelt mit offenen Armen auf einen zu, der Angriff ist eine Umarmung.
  - **Hexenringler** (statt Panda): flache Scheibe mit türkis-orangen Wachstumsringen und Schleimfäden, Augen oben am Rand, vier Wurzelbeine. Die Scheibe eiert wie ein Teller. Kommt in runden Grüppchen, also als Hexenring.
  - **Hüpfbovist** (statt Kröte): warzige giftgelbe Kugel mit nassem violettem Maul, Sporenpusteln und einem Auge auf einem Stiel. Pumpt im Sitzen, streckt sich im Sprung, Zunge ist ein klebriger Pilzfaden.
  - **Rammporling** (statt Schaf): schwerer Vierbeiner aus geschichteten Baumpilzen, schwarz mit glühend orange-gelben Rändern, Bernsteintropfen. Die Augen sitzen auf dem Rammschild und werden beim Anlauf rot.
  - **Igelstäubling** (statt Igel): flache indigoblaue Stachelkuppel auf sechs Füßchen, helles Gesicht mit Kussmund. Wuselt, zieht beim Aufplustern Gesicht und Füße ein.
  - **Hüpfmorchel** (statt Eichhörnchen): bernsteinfarbener Wabenkegel auf federndem Ringelstiel, hüpft.
  - **Der Hallimasch** (Boss): viele Hüte zu einem Wesen verwachsen, honiggold, lila Licht in den Rissen und im Bauchmaul, zwei ungleiche Augen und ein drittes am Seitenhut, zieht Myzelfäden hinter sich her. Richtet sich beim Aufladen mit ausgebreiteten Armen auf.
- **Kosten:** gleiche Pipeline wie die Tiere (ein Mesh je Art, Bewegungen vorgebacken, ein instanzierter Draw Call je Art). Dreiecke je Wesen (Körper / Schatten), Tier → Pilzwesen: Waschbär 2636/992 → 1143/404 · Panda 2072/792 → 1021/442 · Kröte 1275/517 → 957/347 · Schaf 2804/1352 → 1703/815 · Igel 2380/352 → 1538/269 · Eichhörnchen 2056/764 → 569/145 · Boss 2717/1052 → 1934/754. Die Gegnerzahl bleibt.
- **Code:** `src/view/fungi.ts` (Modelle, Bewegung, Zusammenfallen), Schlüssel `f_<rolle>` in `animals.ts` (`animalKey`, `setEnemyLook`), `herd.ts` unverändert bis auf den Schlüssel. Vorschau: `/classic/pilzwesen.html` (alle Bewegungen, Nacht, Silhouetten-Test).
- **Offen (Basti):** Sounds der Gegner sind noch die der Tiere. Die Wesen heißen im Testraum schon neu, sonst gibt es keine Texte.

## 29.11.2026 Stelzstumpf (neues Pilzwesen, eigene Rolle „Brecher“)
- Basti: ausgehöhlter morscher Baumstamm mit dicker Borke und gewellt-zackigem Rand, gefüllt mit lilagrauer Pilzmasse, die unten in Fäden und Wülsten herausquillt; spitze Wurzelstelzen mit Verästelungen, die sich kreisend bewegen (nur unten). An 3 Rissen Gruppen aus 4-6 Pilzen (erst schräg, dann senkrecht zum Licht), Kappen satt lila mit leichtem Glow. Zwei gelbe Augen in Löchern vorne. Doppelt so groß wie der Spieler, träge, bewegt sich in Schüben.
- Neuer Gegnertyp `stump` (kein Tier-Gegenstück; auch bei `enemies.look: animals` als Pilzwesen). Werte in `balancing.yaml` unter `enemies.stump` und `waves.types.stump`: 34 HP, im Schnitt 0,8 m/s in Schüben (1,5 s, Spitze ca. 2,8x), Stampfer alle 2,2 s (7 Schaden im Umkreis 1,3 m, 0,3 s Betäubung, 9 Feldschaden), kein Rückstoß, nie Elite, 4x Myzel-XP, Feuer +50 %. Ab Welle 13 einzeln, selten, max. 3 gleichzeitig.
- 29.11.2026 Nachtrag (Basti): oben aus der Öffnung wachsen 18 lila Pilze (dichte Krone), Augenlöcher schwarz umrandet statt lila Ring. Jetzt ca. 6100 Dreiecke.
- Umsetzung: `src/view/fungi.ts` (stelzstumpf, stilts, deathStump), Rig.sheet für den hohlen Stamm, leuchtende Kappen über das „puff“-Mesh (FUNGUS_GLOW). Simulation schickt die Schub-Phase im Snapshot (aux), die Wurzeln laufen synchron dazu. Vorschau `/classic/pilzwesen.html?only=f_stump`. ca. 4500 Dreiecke (größer als die anderen, dafür höchstens 3 gleichzeitig).

## Nesselqualle: zweites Pilzwesen in der Igel-Rolle (29.11.2026, Basti)

Basti: „Ein anderes Pilzwesen sieht aus wie eine Qualle aus Pilzmaterial. Die Tentakel der Qualle funktionieren als Arme und Beine. Es hat 2 als Arme und drei als Beine. Die Kappe ist breit und flach, an den Rändern teils starke Einschnitte. Manche Ränder hängen weiter runter als andere. Asymmetrische Form. Aus der Hauptkappe wachsen kleinere Geschwüre, wie kleine Cluster von Blasen, ähnlich wie Schaum oder Fischeier, die orange leuchten. Der Pilz ist sonst am Stiel weiß/eierschal und an der Kappe ockerfarben bis grün-grau.“

- **Rolle:** Igel (kommt in Gruppen ab Welle 11, plustert sich im Takt auf = Stachelschaden). Eine Qualle nesselt: beim Aufplustern bläht sich der Schirm, alle Tentakel spreizen sich, die Bläschen blitzen orange auf, der Ring am Boden ist orange. Verhalten und Werte sind die des Igels, nichts an Simulation, Netcode oder Spielstand ändert sich.
- **Anteil:** neuer Schalter `enemies.variants` in `balancing.yaml`, `f_qualle: 0.5` = die Hälfte der Igel-Gegner ist eine Nesselqualle, der Rest bleibt Igelstäubling. Ausgewählt nach Gegner-Nummer in Viererblöcken (eine Gruppe kommt meist als eine Art, auf allen Koop-Geräten gleich). `0` = aus. Weitere Pilzwesen für vorhandene Rollen kommen über denselben Schalter dazu (`FUNGUS_ROLE` in `fungi.ts`).
- **Aussehen:** breiter, flacher, schiefer Schirm (ocker in der Mitte, grün-grau zum Rand, feine nasse Streifen), fünf tiefe Einschnitte, vier Lappen hängen unterschiedlich weit herunter. Die zwei blauen Augen sitzen auf den Lappen links und rechts vom vorderen Einschnitt. Darunter ein eierschalfarbener Stiel-Knubbel, drei Tentakel-Beine (hinten, links, rechts, die Spitzen rollen sich am Boden ein), zwei Tentakel-Arme vorne. Sieben Bläschen-Cluster (orange, leuchten auch nachts) liegen als „Stachel“-Mesh auf dem Schirm.
- **Bewegung:** Dreibein-Gang (ein Bein nach dem anderen, die Spitzen ringeln nach), der Schirm pumpt zweimal pro Schritt wie eine schwimmende Qualle, die Arme treiben wie unter Wasser. Angriff: beide Arme peitschen nach vorne. Betäubt: Schirm eiert, Tentakel hängen schlaff. Tod: sackt wie die anderen Pilzwesen zusammen, Sporenwolke orange.
- **Kosten:** 2285 Dreiecke Körper / 281 Schatten (Igel als Tier 2380/352), ein zusätzlicher instanzierter Draw Call, sobald Nesselquallen im Spiel sind, Shader beim Start vorgewärmt. Die Gegnerzahl bleibt.
- **Code:** `nesselqualle()` + `jelly()` in `src/view/fungi.ts`, `animalKey(type, boss, id)` in `animals.ts`, Leuchten/Blitzfarbe der Stacheln in `herd.ts`. Vorschau: `/classic/pilzwesen.html?only=f_qualle`.

## Schluchten mit lila-gelbem Leuchten, entsättigter Boden (29.11.2026, Basti)

Nach Bastis Referenzbild (dunkler, steiniger Boden, an den Rändern tiefe Risse mit violettem Glühen).
- **Echte Geometrie:** 5 große Schluchten am Gartenrand (ab ca. 10,7 m, wo keine Feldplätze mehr im Weg sind, neben den Nussbaum-Lichtungen) bis in den Nebel. Der Boden hat dort Löcher, die Wände sind low poly nach unten extrudiert (oben breit, mit einem zackigen Absatz in der Mitte, unten schmal), flache Facetten.
- **Begehbarkeit:** niemand fällt hinein. Spieler werden an der Kante gehalten (auch in der Koop-Vorhersage), Gegner rutschen an der Kante entlang. Die Schluchten haben bewusst keine Seitenäste aus Geometrie, damit keine Taschen entstehen, in denen Gegner hängen bleiben. Pilze wachsen nicht hinein, der Händler fährt nicht hindurch. Headless-Test `tools/balance/chasm-test.ts` (alle Gegnerarten aus allen Richtungen). Bot-Vergleich 16 Läufe: keine Änderung (Median Welle 21 mit und ohne).
- **Licht nur im Shader (keine Lichtquelle):** Wände werden nach unten schwarz, vom Grund steigt Leuchten auf (Adern), Farbverlauf `chasms.look.glow` überwiegend Lila, an heißen Stellen gelblich. Auf dem Boden: Abdunkeln an der Kante, schmaler lila Schein, feine verzweigte Haarrisse (nur Textur), die nahe der Schluchten mitglühen. Nachts stärker (Bloom greift).
- **Boden entsättigt:** `ground.saturation` 0,45, `brightness` 0,82, leicht warmer `tint`; gilt für den gemalten Boden und die Erde der Felder. Der Boden geht erst ab 15 m in den Nebel über (vorher 12,5 m), damit die Schluchten zu sehen sind (`ground.fog`).
- **Kosten:** ein zusätzlicher Draw Call (alle Schluchten in einem Mesh, ca. 600 Dreiecke), zwei kleine Texturen (Abstandsfeld 256², Haarrisse 1024²), beim Start einmal berechnet. Kein Schattenpass.
- **Code:** Layout + Kollision `src/sim/chasms.ts`, Aussehen `setChasms()` in `src/view/world.ts`, Boden-Shader `src/view/textures.ts`. Alles in `balancing.yaml` unter `chasms` und `ground`; `chasms.on: false` = alter flacher Boden. Im Waffentest-Raum gibt es keine Schluchten.

## Werkbank nur per Fenster, Weizen als erste Technologie, Myzel als Ressource, Myzellenbatterie, Level-Auswahl A/B (29.11.2026, Basti)

- **Auswahl nur im Fenster:** gegen die Werkbank oder den Kompostierer laufen öffnet nichts mehr. Ideen, Dünger und Batterien wählt man im Techtree-Fenster (Glühbirne / Taste). Fertige Ideen holt man weiter an der Werkbank ab (Popup „Fertigstellen“), das ist keine Auswahl.
- **Erste Technologie = Weizenfeld:** der Kompostierer steht von Anfang an links neben der Truhe (`research.startBuildings`, Knoten `b_compost` ist Startknoten). Alte Spielstände ohne Kompostierer bekommen ihn beim Laden (nächster freier Platz, falls belegt).
- **Tutorial:** Erbsenfeld → ernten → schießen → Bildkarte (Glühbirne → Weizendünger → Champignon + Steinpilz pflücken → Kompostierer → Weizenfeld) → Glühbirne leuchtet („Techtree öffnen“) → im Fenster leuchtet die Weizendünger-Karte → Pfeil auf die fehlenden Pilze → Pfeil auf den Kompostierer, halten → Bildkarte Werkbank → Glühbirne → im Fenster leuchtet das Weizenfeld → hämmern → abholen → platzieren. Jeder Schritt hat weiter „Weiter“.
- **Level-up:** keine Myzelle mehr (`xp.mycelEvery: 0`). Stattdessen öffnet sich ein Fenster mit Level-Zahl und zwei Möglichkeiten A und B (`levelChoice.options`), noch ohne Wirkung. Solo steht das Spiel solange, im Koop sieht es jeder für sich. PC: auch Taste A/B oder 1/2.
- **Myzel als Ressource:** die Myzel-Kugeln besiegter Tiere geben weiter XP und zusätzlich Myzel (Team-Vorrat, oben in der Ressourcenliste mit Verbrauch pro Sekunde, rot blinkend wenn leer). Jede Myzelle in einem Feld verbraucht laufend `mycel.drain` Myzel/s, auch zwischen den Wellen. Vorrat leer = keine Autoernte.
- **Myzellenbatterie:** oben im Techtree-Fenster, beliebig oft. Beim Start kostet sie einmal `mycel.battery.cost` Myzel (Wechseln und Zurückwechseln kostet nicht nochmal), dann `mycel.battery.time` s hämmern, abholen, dann setzt man sie wie früher die Myzelle in ein Feld (+1 Stufe) oder in die Truhe (eine, repariert sie langsam, siehe Truhen-Umbau).
- **Balancing (Bot, `tools/balance/mycel-income.ts`):** ohne Bonus bleibt der Myzel-Ertrag über alle Level fast gleich (ca. 1 Myzel/s), weil die XP-Kurve mit den Wellen mitwächst. Damit „zu Beginn 1 Feld auf Stufe 1 und je 5 Level 1 mehr“ aufgeht, zählt das Myzel je XP alle 5 Level einmal mehr (`mycel.levelStep: 5`). Mit `drain: 0.85` trägt der Ertrag im Mittel Level 1-5: 1,0 Felder, 6-10: 2,4, 11-15: 3,5, 16: 4,0 (16 Läufe). Batterie: 60 Myzel (ca. 1 Minute Ertrag am Anfang), 20 s Arbeit.
- **Bot:** stellt eine Batterie für die Truhe her und dann so viele Feldstufen, wie der Ertrag trägt. 24 Läufe seed 1/2: Median Welle 20 (main vorher 21 mit geschenkten Myzellen, ohne Batterien 19).
- **Code:** `sim.ts` (mycStock, mycDrain, mycPerXp, startBuildings, putMycel Truhe, chooseResearch/finishIdea Batterie), `research.ts` (Knotenart `battery`, isRepeat), `ui/techtree.ts` (Batterie-Knopf, Tutorial-Hinweis), `ui/levelchoice.ts`, `ui/tutorial.ts`, `ui/hud.ts`. Snapshot `my`/`md`/`mz`, `rs[8]`. Test: `tools/save/batterie-test.ts`.
### Gegner steigen aus den Schluchten und aus Rissen empor (29.11.2026, Basti)
- Jede Wellengruppe kommt nicht mehr vom Rand, sondern steigt aus dem Boden: meistens aus der Schlucht, die ihrer Richtung am nächsten ist (zwischen 12 und 16,5 m, über ca. 2,5 m der Schlucht verteilt), bei `riftShare` (30 %) der Gruppen reißt stattdessen ein neuer Riss im Boden auf (11,5 bis 14,5 m). Der Riss öffnet sich in 0,7 s, die Gruppe steigt heraus, danach wächst er in 1 s wieder zu. Bei Wellenende schließen sich offene Risse.
- Emporsteigen 1,3 s: das Tier steht dabei still und kommt von unten (in der Schlucht klettert es zur nächsten Kante hinaus). Die Augen-Warnung zeigt in die Richtung der echten Quelle.
- Riss = eine flache Bodenmarke mit eigenem Shader (schwarze Tiefe, Glow-Verlauf der Schluchten, leuchtender Rand, feine Risse), Funken beim Aufreißen, Sound `rift.open`. Shader beim Start vorgewärmt. Koop: Risse (`rq`) und Emporsteigen (`er`) gehen im Snapshot mit.
- Bot (16 Läufe, Welle 20): Median Welle 20 statt 21, etwas mehr Tode, weil die Gruppen näher und gebündelter auftauchen. `chasms.emerge.on: false` = alter Weg vom Rand.
- Code: `emergeSrc` / `emergeStart` / Risse in `src/sim/sim.ts`, `src/view/riftfx.ts`, Test in `tools/balance/chasm-test.ts`.

## Längere Wellen, 1 Minute Pause (29.11.2026, Basti)
- **Wunsch:** Welle dauert ca. 1-3 min, dann 1 min Pause.
- **Pause:** `waves.pauseStart` 15 -> 60 s (Händlerpause bleibt Anfahrt + `merchant.stay`).
- **Wellendauer:** `durationStart` 20 -> 48, `durationPerWave` 1,0 -> 2,4. Mit `countdownAfter` 20 dauert Welle 1 jetzt 68 s, Welle 24 ca. 2 min, Welle 48 ca. 3 min (vorher 40-87 s).
- **Spawn-Takt bleibt gleich** (`gapStart` 6): längere Wellen bringen mehr Gruppen, also mehr Gegner je Welle (Gegnerzahl nie senken). Getestet (Bot, 40 Läufe, seed 1): nur Pause 60 s -> Median Welle 36 statt 21; Takt mitgestreckt (gleiche Gegnerzahl) -> Median 43 und 22 % Siege, viel zu leicht. Gleicher Takt -> Median 21 wie vorher, ca. doppelt so viele Kills, der Bot levelt schneller (Level 12 statt 7 bei Welle 8), erster Boss um Welle 19.

## Techtree und Produktion getrennt, Felder per Bauen-Knopf (29.11.2026, Basti)
- **Zwei Knöpfe, zwei Fenster:** Glühbirne (Taste F) = Techtree mit den Frucht-Bäumen. Düngersack (Taste G) = Produktion mit den Dünger-Karten und der Myzellenbatterie. Am Kompostierer geht direkt die Produktion auf. Der alte Dünger-Reiter im Techtree ist weg.
- **Feld fertig = fertig:** Ist ein Feld oder Gebäude erforscht, wird es ohne Abhol-Popup und ohne Pause freigeschaltet und wartet (`rsPend`, im Snapshot `bq`). Waffen und Upgrades holt man weiter mit dem Popup ab.
- **Bauen-Knopf (Taste B):** zeigt das Feld. Drücken = Geist auf dem passenden Platz, der dem Spieler am nächsten ist (höchstens `research.buildReach` 3 m bis zur Platzmitte), alle passenden Plätze bekommen einen feinen Rand. Man läuft weiter herum, der Geist wandert mit. Dabei wird der Knopf zu Bestätigen (Haken + Feld) und Abbrechen (X, auch Esc). Kein Platz in Reichweite = Geist rot, Bestätigen grau. Mehrere wartende Felder: Zahl am Knopf, eins nach dem anderen.
- **Koop:** die wartenden Felder gehören dem Team, jeder kann sie bauen (Nachricht `rsBuild`, der Host prüft Platz und Abstand). Wer die Verbindung verliert, verliert nichts.
- **Bot:** läuft zum besten Platz und baut (6 Läufe seed 1: Median Welle 19 wie main).
- **Code:** `src/ui/build.ts` (Knopf + Geist-Ziel), `GameView.setBuildGhost`, `Sim.autoFinish` / `buildAt`, `ui/techtree.ts` (mode tech/prod), Tests `tools/coop/research-net.ts`, `tools/save/save-test.ts`.

## Gebäude-Techtree: Thinktank, Truhe durchwühlen, Pilzkomposter, Saftpresse, Myzellenmanufaktur (29.11.2026, Basti)
- Der Techtree schaltet nur noch Gebäude frei, in Reihenfolge: Pilzkomposter → Saftpresse → Myzellenmanufaktur (`research.show: [bau]`, Baum `bau`, Knoten `g_compost/g_press/g_myco`). Die alten Bäume (Waffen, Upgrades, Felder, Forschungstempo) bleiben in der balancing.yaml stehen, sind aber aus. Zurückholen: Zeile `show` auskommentieren, `compost.mode: fert`, `startBuildings` wieder an. Für das alte Waffen-/Upgradesystem kommt später ein eigenes Gebäude.
- Start mit dem Thinktank statt Werkbank: alter, rostiger Panzer mit Löchern auf Slot [1, -3] (weiter weg). Die Figur setzt sich daneben in den Schneidersitz und meditiert (Aktion halten), das treibt die Forschung. Idee hängt am Kanonenrohr. Keine anderen Produktionsgebäude am Start, also auch keine weiteren Waffen; die Erbsenpistole bleibt Startwaffe.
- Starttruhe: Aktion halten = durchwühlen, alle 2 s ein Fund: 60 % eine bekannte Frucht, 20 % eine neue, 10 % drei bekannte, 10 % ein neuer Samen (`chest.rummage`). Sind alle Samen gefunden, kommt ein beliebiger. Früchte gehen an den Spieler, Samen in den Team-Vorrat.
- Pilzkomposter (ersetzt den Kompostierer): Pilze → Soil. Kosten in Pilzpunkten nach Seltenheit (gewöhnlich 1, ungewöhnlich 2, selten 3, episch 5), 6 Punkte + 2 je bisher gemachtem Soil; bezahlt wird mit den häufigsten Pilzen zuerst. Danach 10 s Arbeit am Komposter. Ein Soil wird wie ein erforschtes Feld per Bauen-Knopf gesetzt und ist ein leeres Beet; dort pflanzt man einen gefundenen Samen (G oder antippen).
- Saftpresse: Saft aus Brombeere (Dornen), Blaubeere (Frost), Preiselbeere (Blutung), Zitrone (Blitz), Chili (Brennen), Kohl (Gift, weil 6 Früchte und 5 Effekte genannt waren). Kosten 8 der Frucht aus dem eigenen Vorrat, 8 s Arbeit. Jede Waffe trägt einen Saft; der Debuff greift höchstens alle 8 s, mehrfach gepresst 8 / n s (8 → 4 → 2,67 → 2 → 1,6 → 1,33). Ein anderer Saft ersetzt den alten und startet wieder bei 8 s. Gilt für Erbsenpistole und Weizen-Schrotflinte, für das ganze Team, Taktung je Spieler. Fenster: Frucht wählen (Standard: erste freigeschaltete der Liste), Waffe wählen. Taste H oder Knopf oben rechts.
- Myzellenmanufaktur: baut Myzellenbatterien, sobald genug Myzel da ist (bezahlen, dann Aktion halten).
- Bedienung: Gebäude antippen oder anklicken (am PC nicht, wenn ein Tier näher als 7 m ist, dann schießt der Klick), T öffnet den Techtree, G das Gebäude daneben, H die Saftpresse von überall. In der Nähe zeigt ein Hinweis über dem Gebäude die Taste (PC) oder eine tippende Hand (Handy); der Hinweis selbst ist anklickbar.
- Tutorial: Feld, ernten, schießen, Truhe durchwühlen, zum Thinktank, Pilzkomposter erforschen, meditieren, bauen.

## Bosse in Welle 10 und 20, schwererer Start (29.11.2026, Basti)

- Wellen 1–16 schwerer: `waves.early` (Gegnerzahl ×1,4, Leben ×1,25, läuft bis Welle 16 auf ×1 aus). Ziel: ein geübter Spieler scheitert um Welle 15–20 (Bot mit unendlich Munition: Median 19).
- Umärmling (erste Pilze, früher Waschbär) flieht erst unter 20 % Leben, Elite und Bosse fliehen nie.
- Bosse kommen in `boss.waves` (10, 20) in Spawn-Reihenfolge der Pilzwesen (`boss.order`), Angriffsmuster `boss.kinds` (frost, earth). Ihre Angriffe zerstören keine Felder oder Gebäude, nur Mauern und Mehlsäcke. Die Truhe greifen sie nur an, solange kein Spieler lebt.
- Prozent-Schaden heißt Anteil der Start-Leben des Spielers, nicht mit der Welle skaliert, Schild fängt zuerst ab.
- **Frost-Umärmling (Welle 10):** groß, eisblau, Eiskristallkrone. Nahkampf wie ein Umärmling, Angriffe der Reihe nach: (1) dreht sich 2 Runden à 1,6 s und schießt alle 30° einen stacheligen Eispfeil (30 %, 1 s eingefroren); (2) Eisklumpen aus dem Hut: grau-blauer Schatten 1 s vorher, 5–8 Klumpen bis 5 m um den Spieler, Radius 0,6 m (30 %, 1 s eingefroren), Annahme 3 Salven; (3) Eisboden: alles wird blau und hält an (Felder, Myzel-Ernte, Tiere, Wind), Frost-Vignette mit Eiskristallen, der Spieler rutscht (Griff `ice.grip`), der Boss lädt 2 s und rammt (35 %, Rückstoß).
- **Erdpilz (Welle 20):** großer braun-ockerner Stelzstumpf. (1) Erdriss Richtung Spieler, 15 m/s, 15 m oder bis zum Rand, 0,6 m breit (40 % direkt), 0,3 s danach peitschen stachelige Pilztentakel zu beiden Seiten (25 % bis 0,6 m neben dem Riss, 2 s Dornen = halbe Geschwindigkeit); (2) 8 Stellen links und rechts des Spielers in 5 m, je 2 normale Gegner (Umärmling/Panda) kriechen aus dem Boden; (3) kippt um und rollt als Stamm quer über den ganzen Garten (30 %, 1 s Betäubung), bleibt 0,2–2 s liegen, zielt neu, rollt wieder (Annahme 3 Rollen).
- Alle Werte in `balancing.yaml` unter `enemies.boss` (frost, earth).

## Game-Design-Seite mit Balancing-Diagrammen (01.12.2026, Basti)
- Neue Seite `/classic/design.html` (Quelle `design.html`, `src/design/`): alle Mechaniken des Classic-Spiels zum Nachlesen, die Texte setzen die Zahlen live aus der `balancing.yaml` ein (die Seite lädt sie wie das Spiel unter `./design/`).
- Diagramme (eigene SVG-Kurven mit Tooltip, Handy + PC): Gegner pro Welle nach Art (Monte-Carlo über den echten Wellenplan), Leben und Schaden je Gegner, Gesamtleben, Wellendauer, Wachstumsfaktoren, Bosse (Leben, Angriffe, Zeit bis Kill), Waffen-DPS, Schaden je Munition, Treffer bis Kill, Erntemengen je Feld und mit Myzellenbatterien, Pilzwachstum, Seltenheit, n-tes Soil, XP-Bedarf, Team-Level nach Welle, Myzel-Ertrag, Truhe durchwühlen, Forschung, Saft-Takt, Koop-Faktoren.
- „Balance auf einen Blick“: Gegnerleben pro Sekunde gegen Waffen-DPS, Erbsen-Bedarf gegen Drops + Erbsenfeld, Team-Level, Treffer bis K.O.
- Stellschrauben je Abschnitt ändern Werte nur auf der Seite (gemerkt im Browser und im Link `#d=…`), die Leiste unten zeigt die Änderungen als `pfad: wert`. Ins Spiel wird nichts geschrieben.
- Die Formeln in `src/design/model.ts` bilden `src/sim/sim.ts` nach (startWave, planGroup, waveScale, earlyF, dropOrbs, need, cycOf, autoHarvest, spawnBoss). Ändert sich dort eine Formel, muss model.ts mit.
