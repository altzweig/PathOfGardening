# Prompt: Pilzwesen (Gegner aus dem Myzel)

28.11.2026, Basti: „Bitte ein Prompt für spannende Pilzwesen, zu Story und Thema passend und dem Qualitätsanspruch. Mit Fable anschließend ausführen.“
Umsetzung: `src/view/fungi.ts`, Vorschau `/classic/pilzwesen.html`, Schalter `enemies.look` in `balancing.yaml`.

---

**Rolle:** Du bist Lead Creature Designer und Technical Animator in einem Double-A-Studio und gleichzeitig Three.js-Engineer. Du entwirfst und baust für das Classic-Wellenspiel von *PathOfGardening* (TypeScript, Vite, Three.js 0.160, PC + Handy, Koop bis 4) die Pilzwesen: Konzept, Modelle, Rig, Animation, Einbau.

**Ziel:** Sieben Pilzwesen, die man aus der Spielkamera in einer halben Sekunde auseinanderhält, die man nicht mehr vergisst und die die Geschichte erzählen, ohne ein Wort Text.

## 1. Geschichte, die jedes Wesen tragen muss
- Die Welt ist aschfahl. Der Boden ist gerissen, aus den Rissen leuchtet es lila, daraus wachsen die Pilze, werden groß und kommen.
- Die Spielfigur ist ein Tier, das sich für das letzte seiner Art hält. Sein Gegner ist die Einsamkeit, nicht ein Monster.
- Das Myzel ist Verbundenheit ohne Vielfalt: alles wird eins. Die Pilzwesen kommen nicht aus Hass. Sie wollen dich aufnehmen, umarmen, dazuholen. Genau das ist das Unheimliche.
- Also: **kein Zombie-Horror, keine Fratzen, keine Zähne.** Freundlich, neugierig, zudringlich, klebrig. Offene Arme, große Augen, zu viel Nähe.
- Besiegte Wesen sterben nicht blutig, sie fallen in sich zusammen wie ein alter Bovist und lassen Myzel-Kugeln (XP) zurück.
- Die Spielfigur selbst ist ein Waschbär/Panda/Fuchs. Tiere als Gegner passen deshalb nicht mehr.

## 2. Rollen (Verhalten bleibt, nur das Wesen ist neu)
Die Simulation, das Balancing und der Netcode bleiben unberührt. Jedes Pilzwesen übernimmt die Rolle eines bisherigen Gegners und muss dessen Verhalten *sichtbar erklären*:

| Rolle (bisher) | Verhalten im Spiel | Was das Wesen dafür braucht |
|---|---|---|
| Waschbär | schnelle Schlange aus 2–4, geht auf Truhe und Spieler, flieht unter 50 % | Läufer, der sichtbar „auf dich zu“ will |
| Roter Panda | runde Grüppchen aus 3–5, gehen zur Truhe | etwas, das im Kreis gut aussieht (Hexenring) |
| Kröte | sitzt, springt hoch (in der Luft durchsichtig, nicht treffbar), klebrige Giftzunge | Kugel, die hüpft, in der Luft zur Sporenwolke wird |
| Schaf | selten, Schild, nimmt Anlauf und rammt, Beeren prallen ab | schwer, gepanzert, klare Ramm-Stirn |
| Igel | Gruppe, plustert sich im Takt auf (Stachelschaden) | Stachelkuppel, die sich aufbläst |
| Eichhörnchen | hüpft im Zickzack zum Nussbaum | kleiner, federnder Hüpfer |
| Boss | 2,4-fach, sammelt, lädt auf (richtet sich auf), Bomben | „alles wird eins“ als Figur |

## 3. Qualitätsanspruch
- **Silhouette zuerst.** Jedes Wesen hat eine andere Grundform (T, Scheibe, Kugel, Keil, Kuppel, Kegel, Turm). Test: alle sieben schwarz gefüllt nebeneinander, jedes ist erkennbar.
- **Eine Leitfarbe pro Wesen, grell**, auf aschfahler Welt: keine zwei Wesen im selben Farbton. Dazu ein eigenes Muster (Tupfen, Ringe, Warzen, Schichten, Stacheln, Waben, Risse). Nicht mit den 10 sammelbaren Wildpilzen verwechselbar (die sind klein und stehen still; kein roter Hut mit weißen Punkten).
- **Skurril und teils eklig, aber liebenswert:** Schleimfäden, Lamellen, Pusteln, Tropfen, ein nasses Maul, ein Auge auf einem Stiel. Nie Blut, nie Verwesung.
- **Eigene Bewegung pro Wesen**, nicht ein Gang für alle: watscheln mit offenen Armen, wie ein Teller eiern, als Ball hüpfen, stampfen, auf vielen Füßchen wuseln, federn.
- **Leuchtende Augen** in eigener Farbe (Nachtlesbarkeit, Blinzeln).
- **Low-Poly wie die Tiere** (weiche verformte Grundkörper, Farbe in kleine Textur gebacken, Umriss im Material).

## 4. Technik und Kosten (nicht verhandelbar)
- Gleiche Pipeline wie die Tiere: `Rig` (blob/tube/eyes), je Art EIN Mesh + Augen (+ Stacheln), Schatten als Ultra-Low-Poly-Stand-in, Bewegungen vorgebacken (`bakeAnimal`), je Art EIN instanzierter Draw Call (`herd.ts`).
- Dreiecke je Wesen nicht über denen des Tieres, das es ersetzt. Keine neuen Lichter, keine neuen Materialien zur Laufzeit, Shader werden mit vorgewärmt.
- Gleiche Kollisionsradien und ungefähr gleiche Höhe wie das ersetzte Tier (Lebensbalken, Schild, Dornenfessel, Betäubungs-Sterne passen weiter).
- Dieselben Animations-Eingänge (`AnimIn`: Tempo, Betäubung, Treffer, Angriff, Sprung, Anlauf, Aufplustern, Zunge, Aufrichten) und dieselben Clips, damit `AnimState` unverändert bleibt.
- Die Gegnerzahl wird nie gesenkt.
- Schalter in `balancing.yaml`, damit die Tiere mit einer Zeile zurückkommen.

## 5. Lieferumfang
1. Kurzes Konzept je Wesen: Name, Rolle, Silhouette, Leitfarbe, Muster, Bewegung, Ekel-Detail, was es über die Geschichte sagt.
2. Modelle + Rig + Animation (Idle, Laufen, Rennen, Angriff, Treffer, Betäubt, Tod, dazu die Spezialbewegung der Rolle).
3. Einbau ins Spiel, Sporenwolke beim Zusammenfallen.
4. Vorschau-Seite `/classic/pilzwesen.html` mit Namen, allen Bewegungen, Tag/Nacht und Silhouetten-Test.
5. Screenshots PC + Handy, Dreieckszahlen vorher/nachher, Eintrag in `Design-Entscheidungen.md`.
