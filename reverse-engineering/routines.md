# Rutinas identificadas

Confianza: **V** verificado (ejecutado y comportamiento comprobado en partidas o pruebas), **P** parcial (leído en
el código, no ejercitado del todo), **I** inferido. Las direcciones son las del juego en memoria (después de la
reubicación del crack).

## Muerte y estado de la partida (`$43`)

| `$43` | Causa | Dónde se pone | Conf. |
|---|---|---|---|
| `$01` | robot, su rayo o un orbe (colisión de sprites) | `$95C0` | V |
| `$02` | caída por debajo del piso de la sala | `$86E5` | V (forzada) |
| `$03` | muerte durante una acción (búsqueda, etc.) | `$AD2E`, `$ADC2` (si `$43` ya era distinto de 0) | P |
| `$FF` | tiempo agotado (6:00) | `$83E5` | V |

`$95DA` atiende la muerte: con `$43` negativo va al fin de partida (`$83F2`); con `$43 = 2` dice la frase 7 (grito,
`$9607`) y anima la caída; al final (`$96EF`) suma 10 minutos al reloj (`LDA #$10 / JSR $83C2`).

### Colisión con robots, rayos y orbes — `$94FA` (V)

Llamada desde `$833D` y `$8727`. Si la sala tiene criaturas activas, lee `$D01E` (colisión sprite-sprite) en
**`$9517`**: con el sprite 0 (agente) involucrado calcula distancias (`$9539-$95BE`) y salta a `$95C0` (muerte,
`$43 = 1`); también salta a `$95C0` en `$952A` y `$9535` para otras combinaciones. **Es el único lugar** donde una
colisión mata (`$D01E` se lee además en `$9508` y `$96E3` sólo para limpiarla).

**Modificación "sin muerte por robots":** `$9517` `AD 1E D0` (`LDA $D01E`) → `A9 00 EA` (`LDA #$00 / NOP`).
Verificado: en la primera sala el robot mata al agente dos veces en 1600 cuadros; con el cambio, ninguna.

### Caída — `$869D-$86E7` (V)

Mientras el agente cae (`$41` = cuadros de caída), la posición de los pies es `$8C55 = $8DCD[$3F] + $2D`. Si llega a
`$F8` (debajo del piso de la sala) sigue cayendo fuera de la pantalla (`$86C7`) y pone `$43 = 2`. No interviene
ninguna colisión. Verificado forzando `$2D` en plena caída: con y sin el cambio anterior, `$43 = 2`.

### RUN/STOP — `$71D1` (P)

Lee `$DC01 = $7F` y salta a `$95C0`: es el "suicidio" que describen las instrucciones. Sigue funcionando con el
cambio de los robots (lo pide el jugador).

## Reloj — `$8398` (V)

Llamado desde la IRQ (`$8365`) en cada cuadro. Si `$D5` = 0 y la hora no es 6: `$D1` cuenta 60 llamadas; entonces
suma 1 a los segundos `$D2` (BCD), con acarreo a minutos `$D3` y horas `$D4` (12 → 1). Cuando cambia la hora
incrementa `$C1` (con eso `$8BC0` dispara la frase 1). En `$83DE`: si `$D4 = 6` pone `$43 = $FF`. La partida
empieza a las 12:00:00 (`$39A6`: `$D4 = $12`).

Entrada **`$83C2`** (`ADC $D3 / STA $D3…`): suma minutos con acarreo; la usan las penalidades: 10 minutos por muerte
(`$96F0`) y 2 minutos por usar el teléfono de la computadora de bolsillo (`$7D9F`, `$7DE8`). (Las instrucciones
del crack dicen "dos minutos" por muerte; el código y la emulación dan 10: 12:00 → 12:10 → 12:20.)

**Modificación "tiempo infinito":** `$839A` `F0 01` (`BEQ $839D`) → `EA EA` (el reloj vuelve sin avanzar) y `$83C5`
`85` (`STA $D3`) → `A5` (`LDA $D3`: las penalidades no cambian los minutos). Verificado: con muertes y 600 cuadros
a las 5:59:55 el reloj no se mueve y la partida no termina. Efecto secundario: como la hora nunca cambia, la frase
1 ("Destroy him, my robots!") no vuelve a sonar.

## Voz — motor de Electronic Speech Systems (`$0880-$0CFF`) (V)

| Entrada | Uso |
|---|---|
| `$0880` (`JMP $0C2F`) | A = frase: la arranca (`$0CAB` busca la tabla, `$0C89` prepara el secuenciador, `$0C71` arranca el timer B del CIA2: `$DD06 = 100`, `$DD0F = $91`, NMI en `$DD0D = $82`). A = `$FF`: ¿está hablando? (`$DD0F` bit 0). `$FE`: corta. `$FD`: X/Y = base de la tabla de frases |
| NMI `$0883`, `$08A4`, `$08C3`, `$08D9`, `$08E1` | reproducen un tramo hacia adelante (`INC`), el mismo hacia atrás (`DEC`), mantienen un nivel o terminan; cada uno cambia el vector `$FFFA`. Cada muestra: `LDA muestra / LSR / STA $D418` |
| `$08F2-$098B` | secuenciador de tramos (tabla `$0CF1-$0CFF`) |
| `$BF51` | función del juego: X = frase; la guarda en `$BF50`, apaga las voces, instala la IRQ `$838C`, llama a `$0880` y (salvo frases 4 y 5) espera a que termine |

Frases y su identificación: ver `texts.md`. El juego no tiene que hacer nada especial para que la voz suene: en un
6581 cada voz aporta una continua aunque esté en silencio, y cambiar el volumen produce el escalón audible (el SID
propio lo modela como reSID: `src/audio/sid6581.js`).

## Textos (V)

Filas de ancho fijo copiadas a la pantalla: terminal de seguridad `$A001` (24, tabla de filas `$9FF0`; número de
sala escrito en `$9F10/$9F17`), clave `$A1DC` (19), resumen final `$B844` (punteros `$B96D`, largos `$B97B`,
posiciones `$B982`), récord `$BC42/$BC48` (29), fin `$BCEA` y `$B87E/$B884` (36), computadora de bolsillo `$7BE9`,
`$7FFE`, `$81D7`, `$801A` (22). Detalle e inventario: `texts.md`.

## Inicialización (V)

`$38D2` (también la partida nueva: el vector NMI de RESTORE apunta acá): pila en `$FF`, página cero `$10-$DA` en
0, registros de sprites `$D002-$D012` en 0, `$D015 = $FF`… (ver desensamblado), SID en 0, `$DC0D = $7F`,
`$00 = $2F`, `$01 = $25`, `JSR $7F78`, `JSR $BF3A`… En `$398F` (`JSR $B2B3`) y `$39A3` (`JSR $AFE5`) arma el mapa
con el generador; en `$39A6` pone la hora de inicio (12) y en `$39AB-$39D4` copia letras y dígitos de la ROM de
caracteres. `$39F6`/`$3A01`: frases 2 y 3.

## Piezas del rompecabezas y computadora de bolsillo

### Datos (V)

| Dónde | Qué |
|---|---|
| `$4EF5-$4F24` | Lista de piezas encontradas: número de pieza (0-35); bit 6 = marca roja (la pone el teléfono); `$FF` = fin. La arma `$995C` al encontrar una pieza |
| `$4F25-$4F54` | Color de cada pieza de la lista: el `$D021` de la sala donde se encontró (`$99AE`) |
| `$C3` | Índice en la lista de la pieza de arriba de la ventana de memoria |
| `$BFC0 + 4·n` | Ficha de la pieza n: byte 0 = rompecabezas (0-8; las piezas 4k a 4k+3 son del k), bytes 1-2 = cortes, byte 3 = banderas: bits 0-1 = lugar en su rompecabezas, **bit 2 = volteada de izquierda a derecha, bit 3 = volteada de arriba abajo**. La arma la inicialización (`$B1A7-$B21E`): los bits 2-3 salen del generador (`JSR $82D6 / AND #$0C`) |
| `$5C50 + $90·k` | Las seis ventanas (k = 0-5; `$90` bytes = 18 glifos del juego de caracteres A): 0 y 3 = ventana de memoria (pieza de arriba y de abajo), 1, 2, 4 y 5 = ventanas de trabajo |
| `$C690 + $90·k` | Las mismas ventanas mientras la computadora está apagada: `$B63B` las guarda al apagarla (y pone ahí el mapa) y `$3E5C` las repone al encenderla |
| `$8F`, `$90`, `$92-$97`, `$98-$9D` | Ventana elegida (`$FF` = ninguna), ventana de donde se levantó la pieza que se arrastra, ventanas ocupadas, sus colores |
| `$9F` | Guante: 0 = arrastra una pieza (el sprite 5 la muestra), 1 = libre, 2 = teléfono en pantalla |
| `$4D80-$4DBF` | Datos del sprite 5: marcas rojas de la ventana de memoria (`$3F16`) o la pieza que se arrastra (`$3FA9`) |

Invariante: la ventana de memoria muestra las piezas `$C3` y `$C3+1` de la lista dibujadas según sus banderas. Las
teclas de volteo actúan sólo sobre la ventana elegida, y esa nunca es la 0 ni la 3.

### Rutinas

| Dirección | Qué hace | Conf. |
|---|---|---|
| `$3A15` | Vuelta del bucle del ascensor y los pasillos (`JSR $83EA`: espera un cuadro) | V |
| `$3AC6` | Encender la computadora (fuego en el ascensor o un pasillo): `$3E5C`, panel, guante, `$3F16`; sigue en `$3AF5` | V |
| `$3AF5` | Vuelta del bucle de la computadora de bolsillo (`JSR $83EA`) | V |
| `$3C21` | Teclas según la posición del guante (X/2, Y): voltear de arriba abajo `$3D9D` → `$7901`; de izquierda a derecha `$3DA9` → `$7968`; borrar ventana `$3DB5`; apagar la computadora `$3DDA` (`$B63B`, vuelve a `$3A15`); colores `$3DF3`/`$3DF7`/`$3DFB`. Columna izquierda (`$3C8A`): flecha de arriba `$7A9F` (la lista sube: entra la pieza siguiente), flecha de abajo `$7B32` (baja: entra la anterior), teléfono `$7BC2` | V |
| `$3CBE-$3CDF` | Guante sobre una ventana: la 0 o la 3 levanta una pieza de la lista (`$3D24`, `$9F = 0`); una de trabajo ocupada queda elegida (`$8F`) y, si ya lo estaba, se levanta | V |
| `$3B43-$3C1E` | Soltar la pieza que se arrastra: en su misma ventana, cancela; en una ventana de trabajo vacía, copia; en una ocupada, si el color no coincide dice "COLORS MUST MATCH" (`$8211`), si no encastra (`$802A`) "IMAGES CAN'T OVERLAP" (`$8227`) y si no, la encima. Después llama a `$80B6` | V |
| `$80B6-$816D` | ¿Rompecabezas completo? Compara la ventana elegida con las 9 tarjetas resueltas de `$C9F0` (derechas: por eso un rompecabezas armado al revés hay que voltearlo, y también se llama después de cada volteo). Si coincide y no estaba hecho (`$C8-$D0`; si no, "WE JUST DID THIS ONE"), suma `$D8`, escribe la letra (`$4FB5+k`) en `$345D` y en pantalla (`$43A2`), saca sus cuatro piezas de la lista (`$816E`, compara con `AND #$3F`: ignora la marca roja) y vuelve a dibujar la ventana de memoria (`$812B-$8158`) | V |
| `$9C3A` | Dibuja la pieza A en `$5000` a partir de su ficha (`$9CC4`) y le aplica sus volteos | V |
| `$9C7D` | A/X = ventana, `$E4` = banderas: si el bit 3 está, la voltea de arriba abajo (`$7934` ×10); si está el bit 2, de izquierda a derecha (`$7999` ×21, con la tabla espejo `$C500`). Aplicarla dos veces deja el dibujo como estaba | V |
| `$3F16` | Marcas rojas: apaga el sprite 5, borra sus datos y dibuja una marca (`$3F75`) junto a cada pieza de la ventana de memoria que tenga el bit 6 | V |

### Teléfono — `$7BC2` (V)

`$7BC2` guarda la pantalla bajo el menú (en `$C220`), pone el menú (`$7C44`…) y `$9F = 2`. `$7D8C` atiende la
elección por la Y del guante. Las dos consultas suman 2 minutos (`$7D9F`, `$7DE8`), marcan tonos y ruido de módem y
ejecutan su acción (dirección escrita en `$7DE3`):

- **`$7F80`, "CORRECT ORIENTATIONS OF LEFTMOST PIECES"**: a las piezas `$C3` y `$C3+1` les pone la marca roja
  (`ORA #$40`), les borra los volteos (`AND #$03` en el byte 3 de la ficha) y endereza su dibujo con `$9C7D` sobre
  `$5C50` y `$5E00`. Mensaje `$7D20` ("ORIENTATION CORRECTED") o, sin piezas, `$7D36` ("NOTHING IN MEMORY").
- **`$7FCA`, "HAVE WE ENOUGH PIECES…"**: cuenta las piezas de la lista del mismo rompecabezas que la de arriba;
  con 4 dice "A SOLUTION EXISTS" (`$7CF4`) y si no "NEED MORE PIECES" (`$7D0A`).
- `$7E05`: colgar; repone la pantalla, el panel y las marcas (`$3F16`), y `$9F = 1`.

Comprobado: con las cuatro piezas de un rompecabezas derechas y del mismo color, encimarlas con el guante en una
ventana de trabajo completa el rompecabezas y aparece la letra. Sin enderezar las que vienen volteadas, el juego
responde "IMAGES CAN'T OVERLAP" (`tests/pieces.test.mjs`).

**Botón "Orientar piezas" (modificación):** `src/game/pieces.js` aplica `$7F80` a **toda** la lista: marca roja,
borra los volteos y, para las dos piezas a la vista, endereza el dibujo con `$9C7D` (sobre `$5C50`/`$5E00` con la
computadora encendida, o sobre `$C690`/`$C840` guardadas). Con la computadora encendida vuelve a dibujar las marcas con
`$3F16`. Llama a las rutinas del juego sólo en la vuelta de sus bucles: `$3AF5` con `$9F = 1`, o `$3A15`. Ahí no
queda ninguna rutina a medias. Después restaura los registros y la página cero que usan (`$18`, `$19`, `$E4-$E6`).
En una sala, con una pieza en arrastre o con el teléfono en pantalla, el pedido espera. Verificado contra el
teléfono y contra un dibujo nuevo hecho por el juego (`$812B`).

## Terminal de seguridad — `$9D09` (V)

Se llama desde la sala cuando el agente aprieta arriba frente a una terminal. Medido en el emulador (y usado por la
terminal estilo Commodore 64, `src/game/terminal.js`):

| Dirección | Qué hace |
|---|---|
| `$9D09` | Espera el cuadro, apaga la imagen, silencia el SID y guarda la pantalla (`$4000-$43FF` → `$C100-$C4FF`) y la memoria de color (`$D800-$DBFF` → `$0400-$07FF`, en `$9D3A`). Guarda en la pila los registros de sprites y colores, pone los del monitor (tablas `$9EDA`, `$9EE8`, `$9EF9`), baja el juego de caracteres (`$D018` − 2) y dibuja el monitor fila por fila (tablas `$3733` y `$37A9`) |
| `$9F01` | Número de sala (`$7E`) en el título, filas de texto (`$9FF0`/`$A001`) y la flecha `==>` (`$9FED`: `96 96 97`) en ($10) = `$42AE`. Opción elegida en `$8A` = 2 |
| `$9F68` | Bucle del menú: fuego (`$DC00` bit 4) recién apretado (`$DE` = cómo estaba) → guarda ($10) y llama a `$A0D1`; arriba/abajo (`$DC00` bits 0-1, con `$83` para una sola vez por toque) mueven la flecha entre las opciones 0 (fila 7), 1 (fila 10) y 2 (fila 17), saltando 3 o 7 filas (`$9FE0`); `$9787` es una demora |
| `$A0D1` | Ejecuta `$8A`. `$A194`: para 0 y 1 dibuja el recuadro de la clave y mira el contador (`$A21A`: 0 → `$3446` reinicios, 1 → `$3439` siestas; `$80` = '0'): con uno o más, `Y = $25` ("CLAVE ACEPTADA") y lo descuenta; si no, `Y = $12` ("SE REQUIERE CLAVE") — en `$A1D1` ya está decidido; muestra el mensaje un segundo y repone las filas. Aceptada la 0: `$A0F5` vuelve las plataformas a la copia (`$1FDA`/`$2016`) y las redibuja en la pantalla guardada (`$C1xx`) y en la copia de colores (puntero `$D8xx` + `$2C00` = `$04xx`, `$A177`; colores en `$AC59`, `$AC6A`, `$AC7B`). Aceptada la 1: `$47 = $40`. La 2 saca cuatro bytes de la pila (la vuelta de `$A0D1` y el ($10) guardado) y vuelve a `$9E53` |
| `$9F82` | Vuelta de la opción (0 o 1): `$DE = 0` y sigue el bucle |
| `$9E53` | Cierre: repone pantalla (`$C100` → `$4000`) y colores (`$0400` → `$D800`, en `$9E7C`), el juego de caracteres y los registros, y vuelve a la sala |

`$47` es el contador de los robots: se mueven cuando vale `$FF`; al entrar a una sala (`$A39E`) y al morir (`$95C6`)
vale 0, y con una siesta `$40`; sube 1 cada 4 cuadros (`$8EE0`), así que una siesta los deja quietos unos 15 segundos.
La esfera que persigue al agente (sprite 0) también: su rutina (`$92C1`) no hace nada si `$6D` tiene el bit 7 (la
sala no tiene esfera: `$A73A` lo pone en 0 al armar la sala, `$95CA`/`$95CF` en `$FF`) ni mientras `$47` no sea `$FF`.
Mientras tanto, los choques con los robots no cuentan (`$951A`: con `$47` distinto de `$FF` sólo queda el bit de la
esfera). Si la sala no tiene esfera, la siesta además apaga el sprite 0 en la copia de `$D015` que se repone al cerrar
(`$A0E6`). Medido en el emulador: con siesta los robots no se mueven hasta que `$47` llega a `$FF`; sin siesta, sí.

## Corte del tablero del ascensor — interrupción de la línea 170, `$836D` (V)

En el pasillo y el ascensor la pantalla tiene dos partes: arriba el dibujo del pasillo y abajo el tablero (la
computadora de bolsillo). La interrupción de raster de la línea 170 (la última línea del pasillo) reconoce la
interrupción (`STA $D019`, `$82EF`), programa la siguiente (`$D012` = `$FF`, `$836F`) y, si `$1A` = 0, pone los colores
del tablero: `$D022` = `$0E` (`$8378`), `$D023` = `$06` (`$837D`), `$D021` = `$00` (`$8382`) y el juego de caracteres
`$D018` = `$06` (`$8387`). Los tres colores se escriben mientras se dibuja la misma línea 170 (ciclos 44 a 61): todo lo
que queda a la derecha del momento del cambio sale con los colores del tablero. La interrupción no llega siempre en el
mismo ciclo (depende de la instrucción que estaba haciendo el programa: ciclos 17 o 22 al reconocerla, alternando
cuadro a cuadro mientras el ascensor o el agente se mueven), así que el punto del cambio salta unos 40 píxeles y esa
línea parpadea. Medido: moviendo el ascensor y el agente, sólo la línea 154 del cuadro (la 170 del VIC-II) cambia en
70 de 370 cuadros.

Corrección (`src/game/split-fix.js`, siempre activa en la página): los tres colores se guardan y se escriben recién
antes del cambio del juego de caracteres (`$8387`), que ya cae en el borde derecho (ciclo 58 o más) o al principio de
la línea siguiente. La línea 170 sale entera con los colores del pasillo y el tablero empieza igual que antes; no cambia
la memoria ni el tiempo del programa. Con la corrección, la línea no cambia en ninguno de esos 370 cuadros
(`tests/split-fix.test.mjs`).

## Generador de azar — `$82D6` (V)

`LDA $EB / LSR / LSR / SBC $EB / LSR / ROL $EC / ROR $EB` (registro de desplazamiento de 16 bits en `$EB/$EC`) y
devuelve `LDA $EB / EOR $D012`: la salida depende de la línea de barrido en el momento de la llamada. 42 llamadas
(salas, robots, puzzles). `$B2B3` baraja con él cuatro grupos de 8 en `$FFCC-$FFEB` (permutaciones de salas). La
página cero `$EB/$EC` no la limpia la inicialización: al cargar vale `$86/$86` (editor de pantalla del KERNAL) y
después sigue de partida en partida. Cómo esto hace que cada partida tenga otro mapa, y cómo lo reproduce la versión
web: `entry-point.md`, "Mapa al azar".

## Salas, mapa, ascensor y final

Detalle en `rooms.md`: formato de las salas (`$A39C`) y sus tablas, clases por número de sala, el mapa de 9 × 6
(`$B2B3`, dibujo en `$FC00`, revelado en `$FF30`), cómo el ascensor lee el mapa para saber hasta dónde llega (`$787A`), el
paso de pasillo a sala (`$8B99`) y el final (`$AA40`, `$AAD9`). Ahí también está la torre ampliada.
