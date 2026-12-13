# Textos y voces de Impossible Mission, y traducción al castellano

Generado por `node tools/texts-doc.mjs` desde `src/game/spanish.js` y `src/data/speech-es.json`. En las
filas, `·` es un espacio y `‹hh›` un código que no es texto (ícono). La traducción es una modificación
opcional: no forma parte del juego original.

## Cómo dibuja el juego los textos (verificado)

- Durante la inicialización ($39AB-$39D4) el juego copia de la ROM de caracteres del C64 las letras A-Z y los
  dígitos 0-9 a dos juegos de caracteres propios. Los textos están codificados según el juego de caracteres:
  - **A** ($5800): letras desde $66, dígitos desde $80, espacio $53, signos `:` $F6, `.` $F7, `(` $F8, `)` $F9, `'` $FA, `-` $FB, `?` $1B.
  - **B** ($4800): letras desde $71, dígitos desde $8B, espacio $53, signos `*` $95, `=` $96, `>` $97, `/` $DD, `.` $FE.
- Cada texto es una fila de ancho fijo rellena con espacios, que una rutina copia tal cual a la pantalla
  (o, en el resumen final, una cadena con puntero y largo en tablas). No hay fin de cadena.
- Inventario por búsqueda en las dos codificaciones: `node tools/text-scan.mjs`.

## Traducción

- Cada fila se reescribe con el **mismo ancho**; no se tocan código ni tablas. Se respetan las posiciones que el
  juego completa al correr (número de terminal, contadores, puntajes).
- Letras nuevas sólo en el juego B, en glifos vacíos que el juego nunca escribe, nunca lee como sprite y nunca
  muestra (medido con `tools/charset-usage.mjs` y `tools/charset-free.mjs`, con varios mapas y RESTORE): Á $E0, É $E1, Í $E2, Ó $E3, Ú $E4, Ñ $E5, ¿ $E6, ¡ $E7.
- El juego A no tiene lugar: sus glifos vacíos ($8A-$F5) son el búfer donde la computadora de bolsillo dibuja las
  piezas del puzzle. Por eso sus textos están redactados sin tildes ni "¿", con frases que no los necesitan.
- Quedan en inglés: las contraseñas del juego (SWORDFISH, ASPARAGUS, ARTICHOKE, CROCODILE, ALLIGATOR, ALBATROSS,
  BUTTERFLY, CORMORANT, en $208E), porque son la clave que se arma con las piezas; los récords que trae el disco
  (iniciales del crack); y los carteles "Searching" y "Nothing here" de la búsqueda en los muebles, que no son
  texto sino gráficos (no aparecen en ninguna de las dos codificaciones). **Pendiente:** redibujarlos.

### Terminal de seguridad (24 caracteres por fila, rutina $A001; número de sala en las posiciones 18-19)

| Dirección | Original | Castellano |
|---|---|---|
| $A029 (B) | `SECURITY·TERMINAL·00·***` | `PUESTO·DE·CONTROL·00·***` |
| $A041 (B) | `··SELECT·FUNCTION·······` | `··ELEGÍ·UNA·FUNCIÓN·····` |
| $A059 (B) | `RESET·LIFTING·PLATFORMS·` | `REINICIAR·PLATAFORMAS···` |
| $A071 (B) | `··IN·THIS·ROOM.·········` | `··DE·ESTA·SALA.·········` |
| $A089 (B) | `TEMPORARILY·DISABLE·····` | `DESACTIVAR·POR·UN·RATO··` |
| $A0A1 (B) | `··ROBOTS·IN·THIS·ROOM.··` | `··LOS·ROBOTS·DE·LA·SALA.` |
| $A0B9 (B) | `LOG·OFF.················` | `CERRAR·SESIÓN.··········` |

### Terminal con clave (19, $A1DC)

| Dirección | Original | Castellano |
|---|---|---|
| $A21C (B) | `·PASSWORD·REQUIRED·` | `·SE·REQUIERE·CLAVE·` |
| $A22F (B) | `·PASSWORD·ACCEPTED·` | `··CLAVE·ACEPTADA···` |

### Resumen final (punteros $B96D, largos $B97B, rutina $B844) y récord ($BC42/$BC48)

| Dirección | Original | Castellano |
|---|---|---|
| $B89A (B) | `PUZZLE·PIECES·FOUND` | `PIEZAS·ENCONTRADAS·` |
| $B8AD (B) | `PASSWORDS·FOUND` | `CLAVES·HALLADAS` |
| $B8BC (B) | `PUZZLES·SOLVED` | `PUZZLES·HECHOS` |
| $B8CA (B) | `SECONDS·REMAINING` | `SEGUNDOS·DE·SOBRA` |
| $B8DB (B) | `MISSION·COMPLETE` | `MISIÓN·CUMPLIDA·` |
| $B8EB (B) | `T·O·T·A·L···S·C·O·R·E` | `P·U·N·T·A·J·E········` |
| $B900 (B) | `··THIS·SURPASSES·THE·PREVIOUS` | `··ESTO·SUPERA·EL·RÉCORD······` |
| $B91D (B) | `··HIGH·SCORE·OF······.·······` | `··ANTERIOR·DE········.·······` |
| $B933 (B) | `···········HALL·OF·FAME` | `·······SALÓN·DE·LA·FAMA` |
| $B94A (B) | `M·I·S·S·I·O·N···T·E·R·M·I·N·A·T·E·D` | `··M·I·S·I·Ó·N···T·E·R·M·I·N·A·D·A··` |

### Fin de partida (36, $BCEA y $B87E/$B884)

| Dirección | Original | Castellano |
|---|---|---|
| $BD8F (B) | `ENTER·YOUR·I.D.·CODE·ON·THE·KEYBOARD` | `ESCRIBÍ·TUS·INICIALES·CON·EL·TECLADO` |
| $BDB3 (B) | `HIT·RESTORE·OR·RUN/STOP·FOR·NEW·GAME` | `APRETÁ·RESTORE·O·RUN/STOP·PARA·JUGAR` |

### Computadora de bolsillo: panel (22, $801A)

| Dirección | Original | Castellano |
|---|---|---|
| $3431 (A) | `SNOOZES:0·LIFT·INITS:0` | `SIESTAS:0··REINICIOS:0` |
| $3459 (A) | `PSW:` | `CLV:` |

### Computadora de bolsillo: teléfono (22, $7BE9 y $7FFE; ‹22›‹23›… son íconos)

| Dirección | Original | Castellano |
|---|---|---|
| $7C44 (A) | `‹22›‹23›CORRECT·ORIENTATIONS` | `‹22›‹23›ORIENTAR·LAS·PIEZAS·` |
| $7C5A (A) | `‹24›‹25›OF·LEFTMOST·PIECES.·` | `‹24›‹25›DEL·LADO·IZQUIERDO.·` |
| $7C86 (A) | `‹22›‹23›HAVE·WE·ENOUGH······` | `‹22›‹23›VER·SI·ALCANZAN·LAS·` |
| $7C9C (A) | `‹26›‹27›PIECES·TO·SOLVE·THE·` | `‹26›‹27›PIEZAS·DEL·PUZZLE···` |
| $7CB2 (A) | `‹24›‹25›UPPER·LEFT·PUZZLE?··` | `‹24›‹25›SUPERIOR·IZQUIERDO.·` |
| $7CDE (A) | `‹28›‹29›HANG·UP.············` | `‹28›‹29›COLGAR.·············` |
| $7CF4 (A) | `····A·SOLUTION·EXISTS.` | `····SE·PUEDE·RESOLVER.` |
| $7D0A (A) | `····NEED·MORE·PIECES.·` | `····FALTAN·PIEZAS.····` |
| $7D20 (A) | `·ORIENTATION·CORRECTED` | `··PIEZAS·ORIENTADAS···` |
| $7D36 (A) | `····NOTHING·IN·MEMORY·` | `··NADA·EN·LA·MEMORIA··` |

### Computadora de bolsillo: mensajes (22, $81D7 y $82AB)

| Dirección | Original | Castellano |
|---|---|---|
| $81FB (A) | `·····(PUSH·BUTTON)····` | `···(APRETAR·FUEGO)····` |
| $8211 (A) | `···COLORS·MUST·MATCH··` | `·EL·COLOR·NO·COINCIDE·` |
| $8227 (A) | `·IMAGES·CAN'T·OVERLAP·` | `·NO·SE·PUEDEN·ENCIMAR·` |
| $823D (A) | `···NO·IMAGE·SELECTED··` | `·NO·HAY·IMAGEN·ELEGIDA` |
| $8253 (A) | `·····END·OF·MEMORY····` | `····MEMORIA·LLENA·····` |
| $8269 (A) | `······CAN'T·UNDO······` | `·NO·SE·PUEDE·DESHACER·` |
| $827F (A) | `···TIME·IS·SUSPENDED··` | `··TIEMPO·SUSPENDIDO···` |
| $8295 (A) | `·WE·JUST·DID·THIS·ONE·` | `··ESTE·YA·LO·HICIMOS··` |

## Voces

El juego habla con el motor de Electronic Speech Systems ($0880): `$BF51` (X = frase) guarda la frase en $BF50,
apaga las voces del SID y arranca el timer B del CIA2; cada NMI (cada 101 ciclos, ≈ 9,75 kHz) escribe una muestra
de 4 bits en el volumen del SID ($D418). Las frases 4 y 5 se piden sin esperar; las demás detienen el juego hasta
que terminan. Duración medida con `tools/speech-dump.mjs`; identificación por el contexto en el código y por la
envolvente de cada grabación (no hay reconocimiento de voz disponible: las frases 0, 4 y 6 no se identificaron).

| Frase | Dónde se pide | Duración | Contenido | Castellano |
|---|---|---|---|---|
| 0 | $B870, al terminar con tiempo (victoria) | 0.28 s | corta, sin identificar | — (sin palabras o sin identificar) |
| 1 | $8BCA, al cambiar la hora del reloj | 2.50 s | "Destroy him, my robots!" (6 sílabas) | "¡Destrúyanlo, mis robots!" |
| 2 | $39F6, al empezar | 1.54 s | "Another visitor." | "Otro visitante." |
| 3 | $3A01, al empezar | 4.24 s | "Stay a while... stay forever!" | "Quedate un rato... ¡quedate para siempre!" |
| 4 | $AB25 (asincrónica) | 3.30 s | dos ráfagas separadas, sin identificar | — (sin palabras o sin identificar) |
| 5 | $8409, fin del tiempo (asincrónica) | 3.66 s | risa (7 golpes regulares) | — (sin palabras o sin identificar) |
| 6 | (nadie la pide) | 0.22 s | corta, sin identificar | — (sin palabras o sin identificar) |
| 7 | $9607, muerte por caída | 3.80 s | grito de la caída | — (sin palabras o sin identificar) |

La voz en castellano se sintetizó con la voz "Microsoft Raul" (es-MX) de Windows (`tools/tts-es.ps1`, con el tono
apenas más bajo que el de esa voz: -5 %) y suena mientras corre la frase original (`src/game/speech.js`), ajustada a la
duración de cada frase: la memoria y los tiempos del juego no cambian. `tools/make-speech-es.mjs` la guarda de dos
formas. Con las voces claras (la opción `voiceHD`, prendida de entrada): a 16 kHz, con el mismo tratamiento que las
voces de los personajes (`tools/lib/voice-clean.mjs`: sin el retumbe grave, más presencia donde están las
consonantes, comprimida y al mismo volumen) y en ADPCM de 4 bits; sale por el canal de voz aparte del SID
(`voiceHook`, al medio) y el volumen del SID queda en 8. Como en el C64: a 4 bits y 8 kHz, por el volumen del mismo
modelo del SID 6581. Grabaciones para escuchar: `reverse-engineering/dumps/speech/inicio-original.wav` y
`reverse-engineering/dumps/speech-es/inicio-castellano.wav` (los primeros 8 segundos de la partida, con las voces
claras).

### Bienvenida de Elvin (cambia en cada partida)

Con la voz en castellano, las frases 2 y 3 no dicen siempre lo mismo: en cada partida `src/game/speech.js` elige un
comienzo (en lugar de la frase 2) y un remate (en lugar de la frase 3), sin repetir los últimos, y un ánimo (tranquilo,
amenazante, en un susurro, a los gritos, burlón, riéndose, encantado, enojado o aburrido) con un tono de 0,98 a 1,10
(`TONE`). Siempre entra en el tiempo de la frase original y sale como subtítulo. Textos: `tools/elvin-welcome.json`
(son de esta versión, salvo los primeros, que son la traducción de las frases 2 y 3).

Pedido: "que la voz de ELVIN del principio se escuche mejor, no tan grave". Antes la síntesis iba un 25 % más grave,
el ánimo le cambiaba el tono entero (y con el tono cambian los formantes, como una cinta más lenta), el tono de cada
partida iba de 0,90 a 1,10 y todo salía a 4 bits y 8 kHz: se oía apagada y muy grave. Ahora la síntesis va un 5 %
abajo, el ánimo cambia el tono la mitad (`MOOD_PITCH`, `elvinPitch`), el tono de cada partida va de 0,98 a 1,10 y,
con las voces claras, sale a 16 kHz y más fuerte (1,25 veces en el canal de voz, `HD_GAIN`; si el promedio de la voz
pasa de 0,22, como a los gritos, se baja: `HD_MAX_RMS`). Medida, la voz pasó de 92 a 105 Hz en promedio, y la
grabación del comienzo, de 99 a 110 Hz y casi al doble de volumen.

El ánimo se aplica con las funciones de la voz de Centinela (`shiftVoice` y `stretch`, `src/game/android-mood.js`), que
devuelven muestras de -1 a 1. Como en el C64, el motor del juego pone 16 niveles en el volumen del SID (`$D418`), así
que recién al final se pasan a 0-15 (`7,5 + 7,5 × muestra`). Antes se copiaban tal cual: casi todo quedaba en 0 y la
bienvenida no se oía (sólo un golpe al principio de cada frase). Además (en los dos modos), si lo más fuerte de las
dos partes (el percentil 99) queda por debajo de 0,55 (`LOUD`; pasa con el susurro), se suben juntas hasta 3 veces
(`MAX_BOOST`) para que se distinga.

| Comienzos (frase 2) | Remates (frase 3) |
|---|---|
| "Otro visitante." | "Quedate un rato... ¡quedate para siempre!" |
| "Vaya, vaya." | "Mis robots tenían ganas de jugar." |
| "Hola, agente." | "Pasá, pasá... la salida no existe." |
| "¿Otra vez vos?" | "Esta torre se come a los curiosos." |
| "Mirá quién vino." | "Ponete cómodo. No vas a salir." |
| "Un intruso." | "Mis robots ya conocen tu cara." |
| "Ah, compañía." | "Nadie escapa de mi fortaleza." |
| "Qué sorpresa." | "Hay lugar para uno más... en el sótano." |
| "Te esperaba." | "Cada sala tiene una sorpresa para vos." |
| "Hola, espía." | "Contá los segundos, agente. Yo ya empecé." |
| "Llegó alguien." | "¿Venís por la clave? Qué tierno." |
| "Por fin llegás." | "Bienvenido a tu última misión." |
|  | "Mis robots no comen hace semanas." |
|  | "Te diría que te vayas... pero no podés." |
