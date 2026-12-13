# Punto de entrada, arranque sin ROMs y mapa al azar

## Resumen

| Punto | Dirección | Qué es | Evidencia |
|---|---|---|---|
| BASIC | `$080D` | `SYS π*656` → descompresor del crack | listado del BASIC (`tools/d64.py`) |
| Cargador de récords del crack | `$3855` | `LOAD "I.MISSION HI/REM",8,1` | desensamblado; VICE carga el archivo real |
| **Inicialización del juego** | **`$38D2`** | `SEI / CLD / LDX #$FF / TXS`, limpia página cero, sprites y SID, `$01 = $25`; arma el mapa (`$398F`, `$39A3`); copia letras y dígitos de la ROM de caracteres (`$39AB-$39D4`) | desensamblado; VICE |
| Vector NMI (RESTORE) | `$FFFA` → `$38D2` | partida nueva = la misma inicialización | memoria |
| **Arranque de la versión web** | **`$38D2`** | imagen de la máquina + los 36 glifos que copia la inicialización | `tests/entry.test.mjs` |

## Cómo se llega (emulador propio, con las ROMs reales)

`tools/lib/entry-run.mjs` arranca un C64 PAL con KERNAL 901227-03, BASIC 901226-01 y CHARGEN 901225-01 (las de
VICE 3.10, no se distribuyen), espera `READY.`, pone el PRG en memoria como lo haría `LOAD` (con los punteros de
BASIC) y tipea `RUN`. Después contesta como un jugador: ESPACIO en la intro (`$10D8`) y en el título (`$41C3`), y en
el menú del crack `T` y cinco `N` (ningún truco) y `L` (conservar los récords del disco).

Como no hay 1541 emulada, el cargador de récords del crack (`$3855-$38C7`) se resuelve en alto nivel: después de su
`SEI / CLD` se copia a `$CF00` el archivo `I.MISSION HI/REM` del propio disco, se pone `$01 = $36` y se sigue en
`$38C8`, que es lo que hace el código cuando `LOAD` termina bien. Desde ahí todo es el código original.

La opción `L` (y no `R`) es la que no escribe nada en el disco: con `R` el crack graba una tabla nueva (en VICE eso
modificó la copia del D64; desde entonces VICE trabaja sobre una copia temporal).

## Verificación con VICE 3.10 (`node tools/vice/verify-entry.mjs`)

VICE emula la 1541 con el D64 real; se saltan las dos esperas de ESPACIO cambiando el PC y el menú se contesta por
el búfer de teclado (`TNNNNNL`). Comparación de los 64 KB de RAM con el emulador propio:

| Punto | Bytes distintos | Dónde | Explicación |
|---|---:|---|---|
| `$38D2` | 131 (34 tramos) | `$0000`, `$0036`, `$0049`, `$0050`, `$0090-$00F6`, `$0172-$01F2`, `$0204-$0209`, `$0287`, `$028C`, `$CF80-$CFE6`, `$FFFF` | variables del KERNAL y restos de pila de la carga real por el bus serie (en el emulador propio la carga es en alto nivel); `$CF80-$CFE6` es la copia que hace el crack de `$90-$FA`. **El código y los datos del juego, y la tabla de récords `$CF00-$CF7F`, son idénticos** |
| `$39D6` | 715 (82 tramos) | lo anterior más pantallas y el mapa que la inicialización arma | el mapa depende del momento exacto de cada llamada al generador (ver abajo): el núcleo propio hace los accesos de E/S al comienzo de cada instrucción, no en su ciclo exacto, y la carga por el bus serie tarda distinto |

## Mapa al azar, como en el original

La inicialización arma salas, robots y puzzles con el generador `$82D6`: un registro de desplazamiento de 16 bits
en `$EB/$EC` cuya salida se mezcla con la línea de barrido (`LDA $EB / EOR $D012`). Al llegar a `$38D2`, `$EB/$EC`
vale siempre `$86/$86` (lo deja el editor de pantalla del KERNAL), así que **lo que cambia de una partida a otra es la
línea de barrido en cada llamada**, es decir, el momento en que la CPU llega a la inicialización. En un C64 real ese
momento depende de cuándo apretó las teclas el jugador mientras cargaba.

Medido con las ROMs (`runToGameEntry` con distintos tiempos de reacción):

| Espera agregada | Llegada a `$38D2` (línea · ciclo) | Tabla de salas `$FFCC…` | Bytes distintos en `$39D6` |
|---|---|---|---:|
| ninguna (referencia) | 104 · 22 | `07 01 04 05 00 02 06 03 …` | 0 |
| 7 ciclos en la intro | 104 · 38 | `03 01 00 04 05 02 06 07 …` | 736 |
| 59 485 ciclos en la intro | 261 · 31 | `07 06 01 02 00 05 03 04 …` | 759 |
| 12 345 ciclos en el título | 48 · 38 | `04 03 00 01 05 07 06 02 …` | 584 |
| 777 ciclos en el menú | 104 · 22 | igual a la referencia | 0 (el menú espera con `GETIN`, sincronizado con la IRQ) |

La versión web hace lo mismo: arranca la imagen en `$38D2` y, antes de soltar la CPU, corre VIC-II, CIAs y SID una
cantidad de ciclos al azar (hasta 8 cuadros, `randomPhase` en `src/machine/boot.js`, con `crypto.getRandomValues`).
Equivale a llegar a la inicialización en otro momento: la CPU está con las IRQ enmascaradas y sin fuentes de NMI, y la
inicialización apaga y reconoce la IRQ del CIA1 antes de habilitarlas. El juego arma su propio mapa con su propio
generador. En las pruebas, 24 llegadas al azar dieron 23 tablas de salas distintas; con la llegada sin corrimiento el
resultado es byte a byte el de la corrida con ROMs.

RESTORE (y "partida nueva" al final) vuelve a `$38D2` por el vector NMI; como `$EB/$EC` siguió avanzando durante la
partida, el mapa nuevo también es otro (igual que en el original).

## La única ROM que usa el juego

Desde `$38D2` el juego no ejecuta código de ROM (0 instrucciones medidas), pero la inicialización pone `$01 = $21` y
copia de la ROM de caracteres las letras A-Z (`$D008-$D0D7` → `$5B30` y `$4B88`) y los dígitos 0-9 (`$D180-$D1CF` →
`$5C00` y `$4C58`). La imagen trae sólo esos 36 glifos (288 bytes, `charRom` en `src/data/entry-image.json`) y la
versión web los pone en una ROM de caracteres parcial (el resto en cero). Son los mismos bytes que quedan en los
juegos de caracteres del juego en marcha.

Con la primera versión de la imagen (en `$39D6`, después de esas copias) RESTORE dejaba las letras en blanco, porque
la inicialización volvía a copiarlas de una ROM que no estaba. La ROM parcial lo resuelve (`tests/entry.test.mjs`).

## Imagen de arranque (`src/data/entry-image.json`)

`node tools/entry.mjs` guarda el estado completo de la máquina en `$38D2` (CPU, bus, VIC-II, SID, CIAs, 64 KB de RAM
y Color RAM; `src/machine/state.js`) más los 36 glifos, y el hash de la RAM en `$39D6` de la corrida de referencia.

- `tests/entry.test.mjs`: la imagen sale del D64 original (hash); con la llegada sin corrimiento, el juego llega a
  `$39D6` y sigue 300 cuadros **con la misma RAM, pantalla y ciclos** que la corrida completa con ROMs; llegadas al
  azar arman mapas distintos y se juegan normalmente; RESTORE arma otro mapa y conserva las letras.
