# Baumgenerator (`/classic/baeume.html`)

## Aufbau

| Datei | Aufgabe | Läuft in |
|---|---|---|
| `params.ts` | Typen, Arten-Presets, Weber-Penn-Kronenformen | überall |
| `growth.ts` | Astgerüst: Raumkolonisation, rekursive Astebenen, Rohrmodell-Dicken | Worker |
| `mesh.ts` | Rinde (Röhren), Laubkarten, Blüten/Früchte, LOD0/LOD1 als Typed Arrays | Worker |
| `worker.ts` | Worker-Einstieg, gibt die Puffer per Transfer zurück (ohne Kopie) | Worker |
| `textures.ts` | Rinde (Quaternius, normiert und eingefärbt), Birkenrinde, Blattatlanten | Haupt-Thread |
| `index.ts` | `generateTree()`, Worker-Pool, geteilte Materialien, Wind-Shader, LOD2-Impostor | Haupt-Thread |
| `preview.ts` | Seite mit Reglern, Wald-Ansicht (Instancing + LOD), GLB-Export | Haupt-Thread |

## Vorbilder

- **Weber & Penn 1995**, *Creation and Rendering of Realistic Trees*. Das ist die Grundlage von Blenders Sapling-Addon. Übernommen haben wir die Astebenen mit Abgangswinkel, Rotation, Länge, Krümmung, Zufallskrümmung und Lichtzug (`attractionUp`). Dazu kommen die 8 Kronenform-Funktionen (`shapeRatio`) und die Quirle bei Nadelbäumen.
- **ez-tree** von Dan Greenheck (three.js). Übernommen haben wir die Parameter je Ebene (`children`, `start`, `angle`, `length`, `gnarliness`). Dünne Äste krümmen sich stärker als dicke. Kinder werden radial verteilt. Kiefernbüschel sind gekreuzte Doppelkarten. Der Wind besteht aus drei Sinus-Harmonischen mit einem Phasenversatz je Baum.
- **three.js TreeGenerator** (neuere three-Versionen). Übernommen haben wir die Röhren mit Parallel-Transport-Rahmen, das Rohrmodell für die Astdicken, den goldenen Winkel (137,5°), den Lichtzug und den Wurzelanlauf.
- **Raumkolonisation** nach Runions, Lane & Prusinkiewicz 2007. Damit wachsen die breiten, unregelmäßigen Laubkronen (Eiche, Apfel, Weide).

Den Code haben wir nicht übernommen, nur die Verfahren.

## Wuchsmodell je Art

| Art | Modell | Besonderheit |
|---|---|---|
| Eiche, Apfelbaum | Raumkolonisation | Kronenform aus Klumpen, knorrig |
| Weide | Raumkolonisation | Hängetriebe |
| Birke | Astebenen, Form `tendFlame` | Zweige hängen (`up < 0`) |
| Kiefer | Astebenen, Form `spherical` | Krone erst ab 52 % der Höhe, Äste stark gekrümmt |
| Tanne | Astebenen, Form `conical`, 5er-Quirle | Zweige zweizeilig (`rotate 180`) und flach |
| Pappel | Astebenen, Form `tendFlame` | Äste steil, starker Lichtzug |

## Leistung

- Wuchs und Geometrie rechnet ein Worker-Pool mit bis zu 4 Workern. Die Seite friert dabei nicht ein, und die 4 Wald-Varianten entstehen parallel.
- Pro Art und Jahreszeit gibt es nur einen Satz Materialien. Das spart Shader-Programme, und die Instanzen im Wald teilen sich die Materialien.
- Es gibt drei LOD-Stufen mit je höchstens 3 Draw Calls: LOD0, LOD1 (etwa 1/5 der Dreiecke) und LOD2 (Impostor aus 4 Dreiecken). Der Wald nutzt pro Variante, Stufe und Teil ein `InstancedMesh`.
