# Salas, mapa, ascensor y final; torre ampliada

Confianza: **V** verificado (ejecutado y comprobado en el emulador o con pruebas), **P** parcial (leído en el código),
**I** inferido. Direcciones del juego en memoria. Lo de la torre ampliada es una modificación pedida, no es del original.

## Salas (V)

| Dónde | Qué |
|---|---|
| `$0E70-$0EAF` | Tabla de punteros de las 32 salas (2 bytes por número de sala `$00-$1F`) |
| `$0EB0-$1D63` | Datos de las 32 salas, uno detrás del otro (no son restos de la intro: la primera pasada de `memory-map.md` se equivocaba) |
| `$1D64-$1FD9` | Copia de respaldo de las listas de plataformas móviles; `$1FDA` (29 punteros a las listas + `$FFFF`) y `$2016` (29 punteros a sus copias + `$FFFF`) |
| `$20D6` | 30 punteros a las listas de robots; `$2212` 32 tipos de robot (`$B07E` sortea uno por robot en cada partida, de la segunda mitad si la sala tiene orbe) |
| `$232C` | Muebles: 5 bytes por tipo (puntero al dibujo, caracteres-1, ancho-1, clase de búsqueda); tipos `$00-$1A` |
| `$30F3` | 128 punteros al byte de contenido de cada mueble revisable; `$B263` los vacía y reparte 36 piezas, 9 reinicios de plataformas (`$FC`) y 9 siestas (`$FD`): al encontrarlos, `$9948` suma en el panel según la tabla `$A21A` (`$FC` → dígito de `$3446`, "LIFT INITS"; `$FD` → `$3439`, "SNOOZES") |

Formato (lo lee `$A39C` al entrar; `src/game/room-format.js` lo lee y lo escribe, y reproduce byte a byte las 32 salas):

1. Tipo (color de fondo y del pasillo: 3, 5 o 7; con 7 las plataformas móviles son marrones), `$D022`, `$D023`, color de
   las plataformas.
2. Plataformas: (dirección en el búfer `$C100`, largo) hasta `$FF`. Dibuja `largo+1` caracteres (`$45`… y `$46`).
   **La lista se corta si el byte bajo de la dirección es `$FF`** (`$A3F9`): ninguna plataforma puede empezar en la fila
   6 columna 15 ni en la fila 12 columna 31. Las originales las evitan; el generador las corrige.
3. Puertas: (dirección, carácter) hasta `$FF`: 5 filas vacías en la pared y el piso debajo. Fila 1 = puerta alta (piso en
   la fila 6), fila 19 = baja (piso en la 24); columna 0 o 39.
4. Entrada (`$ABDB`): x izquierda, x derecha, y izquierda, y derecha, MSB izquierda, MSB derecha (`$3A` alta, `$CA` baja).
5. Robots (`$A68B`): (tipo, fila del piso, columna) hasta `$FF`. Orbe (`$A714`): `$FF` o (tipo, x, y).
6. `$D025`, `$D026`, color de los robots (`$4B`), segundo color de los robots (`$4C`), sprites encendidos (`$8E` =
   `$0E` + un bit por robot desde el 4 + bit 0 si hay orbe). Los robots parpadean entre los dos colores: `$9207`, en
   cada cuadro, pinta los sprites 4 a 7 (`$D02B-$D02E`) con `$4B` o `$4C` según el bit 3 del contador `$E0`, haya robots
   en esos sprites o no.
7. Plataformas móviles: (fila, columna, n, parada, d0, d1, …, `$FF`) hasta `$FF`. Hay n+1 plataformas apiladas cada 6
   filas que se mueven juntas; "parada" es la actual (0 = abajo) y cambia al jugar (`$AC81`: arriba resta `d[parada]` a
   la fila, abajo suma). Al morir en la sala se reponen desde la copia (`$9675` → `$A0F5` → `$A12E`), lo mismo que con
   un reinicio en la terminal.
8. Muebles: (fila de arriba, columna, tipo, contenido) hasta un byte ≥ `$80`. Contenido: pieza 0-35, `$FC` reinicio
   de plataformas, `$FD` siesta, `$FE` terminal de Elvin (`$AA40`, sala `$05`), `$FB` terminal de los cuartos de claves,
   `$F0` ya revisado, `$FF` nada. Se guarda en la propia sala: el estado de cada sala viaja con sus bytes.

Muebles especiales: tipo `$02` (3×3) es la **terminal de seguridad** (clase de búsqueda `$FF` → `$9D09`; el número de
sala que muestra sale de `$7E`, `$9F01`); `$18`/`$19` son las baldosas de los cuartos de claves, `$1A` su terminal y `$15`
la máquina de Elvin.

### Clase de una sala (V)

El número de sala decide de qué lado y a qué altura están sus puertas (y su dibujo en el mapa):

| Números | Puertas | bit 0 = 0 | bit 0 = 1 |
|---|---|---|---|
| `$00-$07` | izquierda y derecha, a la misma altura | las dos bajas | las dos altas |
| `$08-$0F` | izquierda y derecha, a distinta altura (`$8C16` corrige `$28` en 4) | izq. alta, der. baja | izq. baja, der. alta |
| `$10-$17` | sólo izquierda | alta | baja |
| `$18-$1F` | sólo derecha | alta | baja |

Casos especiales por número: `$11` y `$1B` (cuartos de claves: `$A5BE`, `$7249`, `$A776`, `$71C7`, `$94FE`), `$07` y `$14`
(`$8BAE`: al entrar no suena "Destroy him").

### Sprites en una sala (V)

Sprite 0: el orbe (`$6D` = 0 si hay; puntero `$1E`/`$1F`). Sprites 1 a 3: el agente, en alta resolución, uno encima del
otro (`y`, `y+12`, `y+21`: 42 píxeles de alto). Sprites 4 a 7: los robots, en multicolor (`$A68B`: punteros `$C0`, `$D01C =
$F0`, `$D017 = 0`), en orden: con n robots se usan del 4 al 3+n. El cartel de "revisando" y la pieza encontrada no son
sprites: son caracteres que se dibujan junto al agente (`$9B96`, `$9BBB`). Las salas usan el banco 1 del VIC-II
(`$4000`) y el juego de caracteres B; la pantalla está corrida unos píxeles y el borde tapa la mitad de arriba de la
fila 0, por eso no sirve para escribir.

### Programas de los robots (V)

Cada robot sigue un programa de bytes que interpreta `$8EE3` en cada vuelta del bucle de la sala (de atrás para
adelante, de a uno: `$48` = número de robot, `$49` = 2 × número para los registros del VIC-II).

- **Registro de cada robot:** 6 bytes en `$55 + 6k` para el robot k (sprite 4 + k): `$55` el puntero a su programa
  (desplazamiento en `$2112`-`$2211`), `$56` la velocidad (bits 0-1) y un estado (bit 7), `$57` el comando que está
  haciendo (`$FF`: leer el siguiente), `$58`/`$59` su lugar en la pantalla (para ver el piso y los bordes) y `$5A` la
  fracción del paso. `$54` es el desplazamiento del último registro (`$FF`: no hay robots).
- **Al entrar a la sala** (`$A6B0`): de la lista de robots de la sala (programa, fila, columna) arma cada registro:
  `$55` = programa, `$56` = 1, `$57` = `$FF` (`$A6BD`), la posición en `$D008`+ y `$58`-`$5A`.
- **Los 32 programas:** `$2212` tiene los comienzos; `$B07E` sortea uno por robot en cada partida.
- **Comandos** (`$8F02`: `LDY $55,X / INC $55,X / LDA $2112,Y / STA $57,X`):
  - `$00`-`$3F`: caminar (bit 5 el sentido, bits 0-4 cuánto; frena en los bordes del piso);
  - `$40`-`$7F`: darse vuelta;
  - `$80`-`$8F`: ir hacia el agente (se da vuelta si hace falta y camina);
  - `$90`-`$93`: velocidad;
  - `$94`-`$97`: disparar (el rayo es el sprite 0, ensanchado);
  - `$98`/`$99`: saltar el comando siguiente según el bit 7 de `$56`;
  - `$9A`/`$9B`: saltar el siguiente si ve (o no ve) al agente (mismo piso, de frente);
  - `$9C`-`$9F`: saltar el siguiente al azar;
  - `$A0`-`$BF`: esperar;
  - `$C0`-`$FF`: salto relativo dentro del programa (6 bits con signo).
- **Qué hace cada uno:**
  - van derecho hacia el agente: 0, 1, 5, 16, 17, 30 y 31;
  - si lo ven, lo persiguen rápido: 18, 19, 20 y 28;
  - patrullan y, si lo ven, lo persiguen y le disparan: 10 y 15;
  - disparan, quietos o patrullando: 2, 3, 4, 6, 7, 8, 9 y 14;
  - patrullan: 11, 12, 13, 21 a 24, 26 y 27;
  - vigilan: 25 y 29.
- **Reprogramar** (lo hace Nabla, `src/game/cast.js`): poner un comienzo de `$2212` en `$55`, 1 en `$56` y `$FF` en `$57`,
  igual que `$A6BD`; el robot sigue desde donde está con el programa nuevo. Probado con 30 cambios al azar en 6000
  cuadros (y 60 en las pruebas): el bucle de la sala no se corta y los robots siguen en su piso.

### Choques y muerte del agente (V)

- **Quién los llama:** la interrupción del raster (`$82E7`, vector `$FFFE`): en la línea `$F0` o más, si `$1A` ≠ 0, guarda
  los registros y llama a `$94FA` (los choques), `$8ECA` (los robots: si `$47` = `$FF`, cada robot avanza su programa con
  el intérprete de `$8F02`; si no, `$47` cuenta hasta despertarlos) y `$92C1`. Por eso los robots se mueven y matan en
  cualquier momento de la sala, también mientras el agente revisa un mueble (cuando el bucle de la sala está parado en
  los bucles de revisar, ver "Revisar un mueble").
- **`$950C`** (desde `$94FA`, en cada cuadro):
  - si `$1A` = 0, sólo limpia los choques;
  - si no hay sprites de robots ni de rayo prendidos (`$D015` y `$F1`), no hace nada;
  - si no, en `$9517` lee los choques de sprites (`LDA $D01E`); con los robots dormidos (`$47` ≠ `$FF`) sólo cuenta el
    sprite 0 (el rayo o la esfera).
  - Sin esfera (`$6D` bit 7), un choque con los sprites 0 o 4-7 salta a `$95C0`. Con esfera, la esfera tiene su
    propia prueba de distancia (`$9539`) y los robots (4-7) saltan a `$95C0`.
- **`$95C0`**: `$43` = 1 (lo mató un robot), `$47` = 0 (los robots se quedan quietos), `$6D` = `$FF`; vuelve.
- **La animación** (`$9748`-`$97E4`): el agente queda duro en una pose (punteros `$36`-`$38`). Sus colores (`$D028`-`$D02A`)
  titilan:
  - primero gris claro y gris (`15/12/12` y `12/15/15`);
  - después blanco y gris oscuro (`1/11/11` y `11/1/1`), cambiando la parte de arriba y la de abajo.
  - Al final se desintegra de a píxeles hasta desaparecer. Durante la partida el juego no toca esos colores.
- **Con "los robots no matan"** (`src/game/mods.js`), `$9517` es `LDA #$00 / NOP`: nunca hay choque.

### Revisar un mueble (V)

- **`$9830`** (empujar arriba frente a un mueble): dibuja el cartel (`$9BBB`), pasa el agente a la pose de revisar
  (`INC $3F`) y, según el contenido del mueble, arma la barra (`$4F59,X`: cuánto falta).
- **El bucle de la barra (`$98A3`-`$98EF`):** `JSR $7F6B` (espera el cuadro siguiente: el contador `$E0` lo sube la
  interrupción), mira si murió (`$43`), descuenta la barra y lee el joystick (`$DC00` bit 0): si se suelta arriba,
  termina (`$9C1B`) sin resultado; si la barra llega a cero, sale con lo que había (`$98F1`: nada `$98FA`, pieza
  `$995C`, clave `$9930`...).
- **El bucle del resultado (`$99B4`-`$99CB`):** mientras sigue empujando arriba, `JSR $7F6B` y mira `$43`; al soltar,
  borra el cartel.
- En los dos bucles el juego no pasa por el bucle de la sala (`$724C`), pero los robots siguen (los mueve la
  interrupción). Medido: 250 cuadros revisando, 0 vueltas de `$724C`; las direcciones más visitadas son la espera
  (`$7F70`-`$7F75`) y, desde la interrupción, los robots (`$8EF1`...) y su color (`$9219`).
- **Al revisar, el mueble se borra:** `$9B28` escribe `$F0` en la tabla de la sala y en sus datos (`$9B36`) y tapa el
  mueble con el carácter `$53` (vacío): ya no está en la pantalla.

### Plataformas móviles (V)

- **`$ACEF` (sube) y `$AD7F` (baja):** el ascensor se mueve de a escalones; en cada uno redibuja la plataforma
  (`$AC61`, `$AC4E`), mueve al agente y a los sprites que lleva 4 píxeles (`$AEC5` / `$AED8`: `$D003,Y` y `$2D,Y`) y
  espera dos cuadros: `JSR $7F6B` en `$AD23` y `$AD50` al subir, `$ADB7` y `$ADE7` al bajar (al final, `$AE16` espera
  dos más). Mientras tanto no pasa por `$724C`. `$AD53` y `$ADEA` son además la vuelta de un bucle de dibujo que da
  varias vueltas en el mismo cuadro.
- **`$7F6B`** (la espera de un cuadro): `LDA #1 / CLC / ADC $E0` y espera a que la interrupción suba `$E0` hasta ahí;
  `$7F6D` con A = n espera n cuadros. Se llama desde 39 lugares (el bucle de la sala en `$7249`, revisar, el
  ascensor, la terminal, el pasillo...).
- **El grito de la caída:** cuando el agente cae y muere, el juego reproduce el grito digitalizado de punta a punta
  (la CPU queda en `$0880`-`$08B0` y `$0C18`-`$0C58`, sin esperar cuadros): todo el juego se congela unos 4 segundos.

## Mapa (V)

- `$FF96-$FFCB`: 9 columnas × 6 pisos, una celda por sala (número) o `$FF`. Entre la columna k y la k+1 corre el
  ascensor k (8 ascensores). Lo arma `$B2B3` con el generador `$82D6`: baraja 4 grupos de 8 en `$FFCC-$FFEB`, ubica las
  salas (`$B3F2`) y dibuja los tramos de ascensor que las unen (`$B47E`, `$B52E`).
- `$FC00-$FF2F`: dibujo del mapa, 17 caracteres × 6 pisos × 8 bytes (`$88` por piso), 0 = trazo. Cada sala se dibuja con
  una máscara de `$B593` según su clase (3 caracteres las de dos puertas, 2 las de una) en el carácter `2x-1` del piso;
  el ascensor k ocupa los bits 3-4 del carácter `2k+1`. `$B63B` (al apagar la computadora de bolsillo) lo copia a los
  glifos `$5C50` y escribe los códigos de pantalla desde `$FF30` en `$4289 + 40·(piso+1) + carácter`.
- `$FF30-$FF95`: lo revelado (17 × 6; `$FC` = oculto, si no `$8A` + índice). Revelan `$73E4`/`$B757` (el ascensor, en
  cada cuadro) y `$B74C` (al salir de una sala).
- `$27`/`$28`: posición del agente en el mapa, en píxeles de pantalla (sprite 6, la marca): ascensor k en
  `$27 = $6B + 16k`, piso p en `$28 = $B8 + 8p` (+2 alto, +6 bajo).

## Ascensor y pasillos (V)

- Bucle del ascensor y los pasillos `$3A15`; viaje `$3A7C-$3AC4` (`$8590` baja, `$855A` sube, cada uno vuelve en
  `$3A91`/`$3AB1` después de `$73E4`). `$28` cambia 1 píxel cada 6 pasos (`$1C`): una fila del mapa son unos 80 cuadros.
- El ascensor no tiene tabla propia: **lee el dibujo del mapa**. `$786D`/`$7875`/`$787A` leen el byte del carácter del
  ascensor unos píxeles más arriba o más abajo de `$28` (punteros de fila en `$78A4`): si es `$FF` se terminó el
  ascensor (`$1D` = tope arriba, `$1E` abajo). Los bits de pasillo en ese byte dicen si hay salida a un lado, y el color
  del pasillo es el tipo de la sala de al lado (`$78DC`/`$78D2` → `$78EA`: celda; `$78FD`: primer byte de la sala).
- La inicialización siempre deja al agente arriba de todo del ascensor 0 y por eso dibuja el tope y marca `$1D`
  (`$3998: JSR $7857`).
- Pasillo → sala: `$8B6C-$8BCD`. Al llegar al final, `$8B96: LDA $FF96,Y` (Y = celda) y `$8B99: STA $7E`; `$A248`
  borra, `$A39C` carga la sala (`$A3D0`: puntero de `$0E70`). Sala → pasillo: `$8BD0-$8C42` (`$2B` = celda).

## Final (V)

- `$AA40` (contenido `$FE`, la terminal de Elvin): si la clave de 9 letras está completa (`$345D`), la escena de la
  puerta y sigue en `$AAD9`.
- `$AAD9`: escena final con Elvin y, después, el resumen (`$B7B0`; puntos por piezas `$D6`, claves `$D7`, rompecabezas
  `$D8`): "MISSION COMPLETE" salvo que la hora sea 6 (`$D4`), que da "MISSION TERMINATED". Termina en `JMP $38D2`. Es
  lo mismo que el truco de la tecla Q del crack (`$71DF`). Probado llamándolo desde el ascensor y desde el pasillo.

## Física del agente (medida en el emulador)

- Salto mortal: unos 78 píxeles (≈10 caracteres) a la misma altura, sube 12 píxeles.
- Caída: el agente sigue avanzando mientras cae, unos 4 caracteres de la fila 6 a la 24. Caer entre plataformas no mata;
  sólo pasar el piso de la sala (`$86C7`).

## Memoria libre

`$0400-$07FF` (la pantalla del KERNAL): el juego usa el banco 1 del VIC-II (`$4000`) y no la toca. Medido con cobertura
de lectura, escritura y VIC-II en una partida con ascensor, pasillos y varias salas.

## Torre ampliada (modificación) — `src/game/expansion.js`

Pedido: 50 salas más, que el mapa del ascensor sea móvil para que entren y que al juntar todas las tarjetas aparezca una
puerta arriba para salir, como final.

- **Torre:** 9 columnas × 16 pisos (el 0 queda para la salida). En cada partida se reparten al azar las 32 salas
  originales y las 50 nuevas (columna 0 sólo salas con puerta a la derecha, columna 8 sólo a la izquierda), con todos
  los ascensores conectados entre sí por salas de dos puertas; se empieza abajo de todo, en una puerta alta. La semilla
  sale del mapa que arma el propio juego, así que cambia con el momento de llegada como el original.
- **Ventana de 6 pisos:** el motor sigue viendo su mapa de 9 × 6. En la vuelta de los bucles del viaje (`$3A91`,
  `$3AB1`) la ventana se corre de a un piso para que el agente quede en los pisos 2-3: se reescriben `$FF96`, `$FC00`,
  `$FF30`, los glifos y la pantalla del mapa, y `$28` en 8 píxeles. Como el ascensor lee el mapa relativo a `$28`, es una
  traslación y el viaje sigue igual. Así el mapa del ascensor se desplaza.
- **Números de sala:** el motor sólo necesita la clase; las salas nuevas usan uno de su clase que no es especial (`$00`,
  `$01`, `$08`, `$09`, `$10`, `$13`, `$18`, `$19`). Los datos se buscan por celda: `$8B99` apunta `$0E70` a la sala de la
  celda y `$78FD` devuelve el color de la sala de la celda.
- **Salas nuevas en `$0400`:** al entrar se copian ahí (y su lista de plataformas a la entrada 29 de `$1FDA`/`$2016`, con
  la copia en `$0600`); al entrar a otra sala, al reiniciar o con RESTORE se guardan de vuelta. Las originales quedan en su
  lugar. `$9F03` hace que la terminal muestre el número de la torre (originales 0-31, nuevas 32-81).
- **Partida nueva** (`$38D2`, también RESTORE): se reponen `$0E70` y las entradas 29; después del mapa original (`$3992`)
  se arma la torre; `$3998` saltea el tope del ascensor si el del arranque sigue para arriba; después de la inicialización
  (`$39DA`) se sortean los robots de las salas nuevas como `$B07E` y se reparten de nuevo los muebles: los 128 lugares del
  original y los muebles revisables de las salas nuevas, con 36 piezas, 18 siestas y 18 reinicios.
- **Salida:** cuando se cumple la regla elegida (por defecto las 9 tarjetas armadas, `$D8 = 9`; o las 36 piezas
  encontradas, `$D6 = 36`), que se revisa en `$3A15`, `$3AF5` y el viaje, aparece en el piso 0 una sala de salida (dibujo
  propio: una caja abierta) arriba del ascensor que llega más alto, y ese ascensor se alarga hasta ahí. Al llegar al final
  del pasillo (`$8B99` en esa celda) salta a `$AAD9`: escena final y "MISIÓN CUMPLIDA". La terminal de Elvin original
  sigue funcionando. Con la regla `always` (opción "más fácil") la salida se pone al armar la torre, ya revelada en el
  mapa, sin aviso.

**Terminales en las salas nuevas.** Las 50 salas nuevas tienen terminal. La terminal del juego guarda la memoria de
color en `$0400-$07FF` mientras está abierta (y la repone desde ahí al cerrar), justo donde está la sala nueva que se
juega: medido, al cerrar quedaban distintos 1020 de los 1024 bytes y la sala quedaba dañada (también la guardaba así al
salir). Ahora (`HOOKS.termSave` y siguientes en `expansion.js`) la copia de colores del juego queda aparte mientras la
terminal está abierta, la sala vuelve a su lugar (así "reiniciar plataformas" lee y escribe la sala de verdad) y al
cerrar se intercambian otra vez para que el juego reponga los colores. Los colores de las plataformas que redibuja
"reiniciar" (`STA ($14),Y` en `$AC59`, `$AC6A`, `$AC7B`, apuntando a `$04xx`) van a esa copia aparte. Probado: la sala
queda idéntica y los colores de la sala vuelven igual.

### Centinela, el androide de la banda azul (modificación) — `src/game/android.js`

Pedido: un personaje, un androide con una banda azul, parecido a los robots del juego y que se mueva como ellos, que
vigile al agente (que aparezca seguido, en una esquina), que hable según lo que hace el jugador, que recuerde lo que
juntó ("ve absolutamente todo"), con más de 200 frases, inteligencia y libertad de movimiento; después, ánimo con
pesos que cambien la voz; después, que hable él ("vos sos el robot"), que el tono de la voz cambie con el ánimo,
movimientos de brazos, mejor movimiento según cómo se hacían los sprites en la época y más diálogos.

- **Quién es:** Centinela, la unidad de vigilancia de Elvin. Un cortocircuito lo hizo pensar; la banda azul es la cinta
  aislante que le sostiene los circuitos (si se despega, vuelve a ser un robot sin ideas). Graba todo, se aburre, le
  tiene miedo a que Elvin lo desarme y no puede salir de la torre. Habla en primera persona y en voseo, con palabras
  de máquina (registros, sensores, circuitos, batería): "Te detecté desde el pasillo", "Mis registros: 7 piezas
  encontradas", "Si salís, Elvin me desarma".
- **Dibujo (`src/game/android-art.js`):** propio (no es el robot del juego): un robot flotante con antena, cabeza con
  visor, cuello, hombros, brazos largos con pinzas, torso con la banda y base con propulsor. Un sprite multicolor de
  12 × 21 píxeles dobles, como los robots: los colores `01` y `11` son los de los robots de la sala (`$D025`, `$D026`)
  y el `10` (banda, visor, llama y puños) es el propio: azul, o celeste o blanco si la sala ya usa azul. Cada cuadro
  se arma en el momento con partes: la cabeza según hacia dónde mira (a un lado, al otro, de frente con el visor
  cruzado, de espaldas con la rejilla de la nuca), el cuerpo sin brazos, cada brazo en una de 12 poses (colgando,
  balanceándose, estirado, a media altura, arriba, la mano que tiembla, puño en dos alturas, agarrándose la panza en
  dos alturas, tapándose el visor, haciéndose sombra para mirar; el izquierdo es el espejo del derecho alrededor de la
  columna 6) y la llama en dos tiempos (más grande al subir, chica al bajar). El visor parpadea cada 2-7 segundos y,
  mientras habla, se apaga entre sílaba y sílaba (sigue la envolvente de la voz cada 20 ms).
- **Brazos:** cada brazo sigue una tabla de poses con cuántos cuadros dura cada una (`ARM_ANIMS`) y lleva su propio
  contador; "cercano" es el del lado del agente (o hacia donde va). Quieto se balancea apenas, cada brazo a su ritmo;
  en la esquina, cada tanto se hace sombra con la pinza para mirar al agente; hablando gesticula con el brazo cercano;
  contento saluda; enojado sacude los puños (rojos, del color de la banda); furioso agita los dos brazos sin orden;
  asustado levanta las manos temblando o se tapa el visor; riéndose se agarra la panza; moviéndose, el brazo de atrás
  queda colgando hacia afuera. Entre dos poses lejanas pasa por las intermedias (colgando, estirado, media altura,
  arriba; dos cuadros cada una).
- **Dónde:** en pocas salas, otras en cada partida. Sólo puede estar en las que dejan libre el sprite 7 (hasta 3
  robots; 64 de las 82, originales y nuevas), nunca en la de Elvin ni en las de claves. Solo (sin Tuerca y los demás)
  está en una de cada cuatro de ésas (`CENTINELA_SHARE`); con ellos lo reparte `pickHosts` de `src/game/cast.js` (ver
  Tuerca y Nabla, "Dónde están"). Se elige en `$3992`, cuando la torre ampliada termina de armarse, con la semilla de
  la partida (antes estaba en todas esas salas). En la primera sala de la partida está siempre (se presenta). Al entrar
  aparece en la esquina más lejana al agente (prefiere arriba) y vigila unos 3 segundos.
- **Sprite:** el 7. Sus datos van en `$4400-$447F` (punteros `$10` y `$11`), bloques que sólo usan la computadora de
  bolsillo (`$3D3C`, `$3D41`, `$3EBA`, `$3EE7`) y la vista del ascensor (`$AFEF`, `$B025`, `$B746`). Doble búfer: el
  cuadro nuevo se escribe en el bloque que no se ve y después se cambia el puntero. Se guardan al entrar a la sala y
  se reponen al salir (`$A248`) o con una partida nueva (`$38D2`), junto con los registros del VIC-II y el puntero que
  tenía la sala. Se actualiza en cada vuelta del bucle de la sala justo después de que el juego espera el cuadro
  (`$724C`, a la vuelta de `JSR $7F6B`, que espera que la interrupción incremente `$E0`): medido, el haz está entonces
  en las líneas 269-278, en el borde de abajo, así que el sprite nunca cambia mientras se dibuja (antes se hacía en
  `$7249`, con el haz en las líneas 116 o 150, a mitad de la imagen). El parpadeo de los robots (`$9219`) se saltea
  para ese sprite.
- **Choques:** el VIC-II emulado no registra colisiones del sprite 7 mientras está el androide (`vic.noCollide`; el
  VIC-II real no tiene algo así). Probado con "los robots matan": el agente lo atraviesa y sigue vivo.
- **Ánimo (`src/game/android-mood.js`):** tres pesos entre 0 y 1 (ira, miedo y alegría). Cada cosa que pasa los mueve
  (tabla `EFFECTS`: una pieza +0,2 de ira, una tarjeta +0,3, un robot esquivado +0,08, saltar un robot +0,1, un piso
  nuevo +0,08, la salida abierta +0,35 de ira y +0,25 de miedo, una muerte +0,45 de alegría, una caída +0,12, un mueble
  vacío +0,05, que se le venga encima +0,15 de miedo…) y vuelven solos a su nivel (la diferencia baja a la mitad cada
  17 s). La salida pesa siempre: con la puerta abierta y a 4 pisos o menos (o con casi todas las tarjetas) la ira no
  baja de 0,65; a 1 piso, el miedo no baja de 0,85. El humor es el que domina: riéndose (220 cuadros después de una
  muerte), asustado, furioso (ira ≥ 0,8), enojado, contento o tranquilo.
- **Movimiento:** una grilla de 40 × 25 armada con las plataformas de la sala (dónde entra el sprite sin pisar una
  plataforma y dónde queda flotando sobre un piso) y caminos más cortos sobre ella. Cada 20 cuadros decide según el
  humor y lo que hace el agente: riéndose, se queda en el lugar; asustado, huye lejos y alto; si el agente se le
  viene encima, se aparta por su piso; recién llegado o después de hablar mucho, vuelve a su esquina; enojado o
  furioso, lo enfrenta a 3-5 caracteres; si el agente está quieto o revisando un mueble (o él está contento), se acerca;
  si está en otro piso o lejos, lo sigue a 6-11 caracteres (flota entre pisos por los huecos); si no, patrulla como los
  robots del juego: se desliza unos caracteres por su piso, se frena 20-80 cuadros y gira (los robots, medidos en el
  juego: 1 o 2 píxeles por cuadro, giros cada 1-2 segundos, tramos de 7 a 20 caracteres). La posición lleva fracciones
  de píxel, con velocidad y aceleración: acelera de a 0,09 píxeles por cuadro (0,16 cuando apura) hasta su velocidad
  (1 patrullando, 1,2 acercándose, 1,5 volviendo a la esquina, 2 siguiendo o enfrentando, 2,2 apartándose, 2,4
  huyendo), dobla las esquinas del camino antes de llegar al centro de la celda (sin quiebres) y frena de a poco al
  llegar. Flota con una tabla de senos de 64 pasos (1,5 píxeles). Efectos del humor al dibujarlo: asustado tiembla y a
  veces le da la espalda; furioso se sacude; enojado vibra quieto; riéndose rebota; contento flota más y cada tanto
  (220-420 cuadros) da un saltito (`HOP_DY`: 16 cuadros, sube rápido hasta 5 píxeles y baja más despacio). Ya no da
  vueltas (antes, riéndose giraba sin parar y contento daba una vuelta cada tanto). **La rabieta** (`TANTRUM`, enojado
  o furioso, cada 280-480 cuadros; furioso, cada 170-370): se agacha (8 cuadros, hasta 2 píxeles), toma impulso para
  arriba (8 cuadros, hasta 6 píxeles), baja de golpe a dar un pisotón en el aire (4 cuadros) y se sacude con los dos
  puños en alto, arriba y abajo (16 cuadros, primero de a 2 píxeles y después de a 1). En el pisotón le sale vapor de
  los dos lados de la cabeza, el "#@$%!" de las historietas y polvo abajo de la llama, con un golpe sordo (`pisoton`);
  furioso, además, chispas. En la rabieta no se da vuelta; dormido, con la galletita, llamando a alguien o reprogramado
  no hace rabietas. La banda: roja enojado, roja y naranja furioso, blanca asustado, verde contento (y siempre verde si
  está liberado: ver "Las tarjetas de liberar").
- **Lo que ve (en cualquier sala, aunque él no esté):** revisar un mueble (`$9830`), mueble vacío (`$98FA`), pieza
  (`$995C`, con la sala), reinicio o siesta (`$9930`: X = 0 es `$FC`, reinicio; X = 1 es `$FD`, siesta), terminal
  (`$9D09`), plataforma que sube o baja (`$ACEF`, `$AD7F`), muerte (`$95DA`: `$43` = 1 robot, 2 caída), rendirse
  (`$71DC`), tarjeta armada (`$80FC`), computadora de bolsillo (`$3AC6`), salas visitadas; y en la sala, cuadro a
  cuadro: salto mortal (`$3F` = `$10-$1B`; sobre un robot si hay uno a menos de 5 caracteres en su piso), caída
  (`$41`), caminata (y "corre" si camina 3 segundos seguidos), quieto, robot cerca y robot esquivado (estuvo a menos de
  20 píxeles y un segundo después sigue vivo), yendo hacia una puerta, mucho tiempo sin morir, piso más alto que nunca,
  sala a la que vuelve. Recuerda cada muerte con su sala, su causa y su momento.
- **Charla:** guarda hasta 3 reacciones pendientes ordenadas por importancia (risa y muertes, piezas, siestas y
  reinicios primero) y cada tipo tiene su descanso para no repetirse; esperan mientras él habla. Cuando el agente se
  muere: primero se ríe y después lo comenta (si ya se había muerto en esa sala, eso; si ya van varias, eso, a veces
  con la cuenta, a veces con una escena). La primera vez que aparece se presenta. Al entrar a una sala dice primero lo
  que pasó mientras no estaba (la puerta abierta, tarjetas armadas), qué tan cerca está de la salida, un piso nuevo,
  una sala conocida o algo según su humor. Callado 12-18 segundos, habla según el humor: furioso o enojado (y de lo que
  el jugador logró: piezas, robots esquivados, piso más alto), asustado (y de la salida), contento (y de lo que le
  salió mal: muertes, caídas, muebles vacíos), riéndose; tranquilo, una charla, algo de su memoria con números, cómo
  juega el jugador (saltarín, temerario, cuidadoso, explorador, buscador, apurado) o una frase de vigilancia. Las
  frases y las escenas de cada tipo salen mezcladas y sin repetir hasta agotarse. Si Elvin está hablando (timer B del
  CIA2), espera.
- **Escenas:** 49 diálogos de 3 frases dichas seguidas (con 10 cuadros entre una y otra): presentación (la primera vez),
  charlas cuando está tranquilo (su historia, el cortocircuito y la cinta, llamadas por radio a Elvin que nunca
  contesta, el registro diario, qué hace cuando no hay visitas, el agente anterior), enojado (calcula cómo detenerte,
  cuenta su nivel de enojo), contento (el resumen de tu partida), asustado (propuestas para que te quedes), después de
  una muerte (la grabó de tres ángulos), después de una pieza y con la salida abierta. Una reacción importante (muerte,
  pieza, salto sobre un robot, esquive, susto) corta la escena entre dos frases.
- **Voz:** 398 frases en 43 tipos, 49 escenas (147 frases) y 29 plantillas con número (`tools/android/lines.json`),
  sintetizadas con `tools/android/tts-android.ps1` (voz "Microsoft Raul", con un tono suave por tipo: la risa más aguda
  y rápida) y convertidas con `make-voice.mjs` (eco de 2,5 ms y modulación a 55 Hz para que suene a máquina; 4 bits a
  8 kHz): 1582 s de voz, 8,5 MB en `src/data/android-voice.json`. Las plantillas se dicen uniendo la parte de antes, la
  grabación del número (0-99) y la de después; los terminados en 1 cambian con la palabra que sigue ("veintiuna
  piezas", "veintiún muebles", "la sala veintiuno"), con 18 grabaciones más.
- **Voces claras (alta definición; la opción `voiceHD`, prendida de entrada):** `make-voice.mjs` remuestrea las
  grabaciones de Windows a 16 kHz (sinc con ventana), les saca los silencios de las puntas, las filtra (pasa-altos de
  90 Hz y un realce de +3 dB en 2,8 kHz, donde están las consonantes), las comprime (3:1 arriba de -24 dB), las nivela a
  -17 dB (con un limitador suave arriba de 0,8 y 3 ms de fundido en las puntas) y las guarda en ADPCM IMA de 4 bits,
  eligiendo cada muestra mirando dos adelante (`src/audio/adpcm.js`: más de 28 dB de señal sobre ruido en una voz);
  1479 frases y 5133 s de voz en 55 MB.
  El efecto de máquina ya no está grabado: se agrega al decir la frase (`METAL` en `android-mood.js`: un eco de 2,5 ms
  con más o menos fuerza según quién habla). El humor se calcula en punto flotante (`shiftVoiceSteps`): antes de subir
  el tono, un filtro antialias Butterworth de orden 8; la lectura, con interpolación cúbica (Catmull-Rom). La voz sale
  por un canal aparte del SID (`voiceHook` en `src/audio/sid6581.js`, leído con interpolación cúbica a la frecuencia
  de salida), que se suma después del filtro del SID: mientras suena, la música y los ruidos bajan al 60 % (25 ms para
  bajar, 300 ms para volver) y la voz se reparte en estéreo con ganancia de igual potencia según dónde está quien habla
  (hasta el 60 % para cada lado; `WebAudioOut` pasa a dos canales). Apagada (`m.voiceHD === false`), la voz vuelve
  a salir por el volumen del SID (`$D418`, 4 bits), como en el C64.
- **Tono según el humor (`VOICE` y `shiftVoice` en `android-mood.js`):** al empezar cada frase se calcula la voz del
  humor, con el tono y la velocidad por separado. Primero se estira o encoge el tiempo sin tocar el tono (WSOLA:
  ventanas de Hann de 30 ms superpuestas a la mitad, cada una corrida hasta 6 ms para empalmar donde más se parece a la
  anterior) y después se lee más rápido o más lento, que cambia el tono y deja la duración buscada. Medido con un tono
  de 200 Hz: subir el tono 25 % da 249,8 Hz con la misma duración; acelerar 25 % deja 199,7 Hz y 0,8 de la duración;
  2 s de voz se procesan en 3-12 ms. Tranquilo: la grabación tal cual. Contento: 10 % más agudo y 4 % más rápido, con
  vibrato de 5 Hz y el tono que sube al final. Riéndose: 18 % más agudo, 8 % más rápido, vibrato de 7 Hz. Enojado: 12 %
  más grave y 6 % más lento, más fuerte (recorta) y el tono que baja al final. Furioso: 18 % más grave, más fuerte, con
  zumbido de 30 Hz y, en la mitad de las frases, una traba de máquina rota (un pedacito de 40-60 ms repetido dos o tres
  veces). Asustado: 22 % más agudo, 12 % más rápido, temblor de volumen de 7 Hz, el tono que sube y, en 6 de cada 10
  frases, tartamudea al empezar (repite los primeros 110 ms).
- **Siesta:** cuando una terminal de su sala acepta una siesta (`$A0E2`), Centinela se apaga de golpe: corta lo que
  estaba diciendo y no habla más, apaga el visor y la llama (deja de volar), deja caer los brazos y la banda se pone
  gris. Se cae con gravedad (0,25 píxeles por cuadro²) hasta la primera fila de plataforma que tiene debajo de las
  columnas que ocupa y queda con la base apoyada (7 píxeles más abajo que volando); en la repisa rebota (40 % de la
  velocidad, hasta 4 veces) y, si lo sostiene sólo el borde, se resbala para el lado libre y sigue cayendo hasta la
  repisa siguiente. Tirado, respira (sube y baja un píxel) y cada 3 a 8 segundos, a veces, ronca: un ronquido sintetizado
  (inhalación ronca de ruido grave que vibra unas 34 veces por segundo, un respiro y una exhalación soplada con un
  silbidito), por el volumen del SID como su voz y sin subtítulo. No reacciona, pero sigue anotando lo que pasa. Cuando
  los robots se despiertan (`$47` = `$FF`) vuelve a la celda más cercana de la grilla volando, y se despierta enojado:
  la ira sube y queda enojado 25 segundos aunque pase cualquier otra cosa (salvo reírse de una muerte), 10 segundos más
  por cada siesta (hasta 65) y furioso desde la tercera. Lo dice (se despierta, otra siesta, cuántas veces lo durmieron o
  una escena de tres frases) y, mientras le dura, habla más seguido del rencor ("No me olvido de la siesta"). Se acuerda
  de cada siesta (cuándo y en qué sala): al encontrarlo en otra sala lo recuerda, y si ve al agente en una terminal lo
  amenaza. La terminal estilo Commodore 64 dibuja "Z" sobre él y sobre los robots mientras duermen.
- **Ayudas del jugador:** `installAndroid(m, { flags })` recibe las ayudas activadas en Opciones (robots sin daño,
  tiempo infinito, terminales sin clave, salida abierta desde el principio). Se da cuenta y se burla: es lo primero que
  dice al volver a ver al agente después de presentarse, a veces en vez de avisar que un robot está cerca (si los robots
  no matan), al despertarse de una siesta sin clave, después de una caída mortal con los robots sin daño ("Desactivaste a
  los robots, pero la gravedad no") y cada tanto cuando charla. Las burlas se dicen saltarinas, con una risita y una
  pausa antes de rematar.
- **Muebles, terminal, robots y puertas:** al entrar a la sala arma la lista de muebles con su tamaño, leído de la tabla
  del juego (`$232C`: 5 bytes por tipo; el tercero es la cantidad de caracteres menos 1 y el cuarto el ancho menos 1),
  y el piso donde está cada uno (la fila de arriba más el alto). Qué es cada tipo se identificó mirando cómo los dibuja
  el juego: `$04` cama, `$05` cómoda, `$07` máquina de golosinas, `$08` escritorio, `$0A` chimenea, `$0B` sillón con
  velador, `$0C` bañera, `$0D` lavatorio con espejo, `$0F` inodoro, `$10` lámpara, `$11` sofá, `$12` archivero, `$13`
  televisor, `$14` biblioteca, `$16` computadora, `$17` heladera; `$06` es una mesita y `$00`, `$01`, `$03`, `$09` y `$0E`
  no se distinguen bien (los comenta sin nombrarlos). El agente está "al lado" de un mueble si pisa su piso y su x (la
  que usa Centinela, columna × 8) cae dentro del mueble con un margen. Comenta cada mueble una vez por visita: si el
  agente se queda al lado medio segundo o cuando lo empieza a revisar (`$9830`). Cerca de la terminal (`$02`, con 16
  píxeles de margen) avisa; si ya lo durmieron, ruega con voz temblorosa. Si el agente camina contra una pared hacia
  una puerta, lo amenaza; si un robot está en su piso a menos de 90 píxeles (y a más de 20), le grita que dispare; si el
  agente cae (de un salto o de una plataforma) en un piso donde hay un robot a menos de 160 píxeles, que lo atrape.
- **Revisando un mueble:** al empezar (`$9830`) anota qué mueble es (y lo comenta si todavía no lo hizo en esta visita). Si la revisión sigue más de 125 cuadros con el agente al lado, dice otra cosa de ese mueble (otra frase de su categoría o una frase con su nombre). Al terminar, si no había nada (`$98FA`) dice 6 de cada 10 veces una frase con el nombre del mueble ("No había nada en {obj}. Te lo dije."); si había una pieza (`$995C`), 45 de cada 100. Las frases con el nombre se arman como las de los números: lo de antes, el nombre grabado aparte ("la heladera") y lo de después (`objects` y `objectTemplates` de `tools/android/lines.json`).
- **Chispas (furioso):** cada 2 cuadros salen 4 chispas de la cabeza o de la banda, en cualquier dirección (1,6 a 3,2 píxeles por cuadro, con un empujón hacia arriba), caen con gravedad (0,15) y duran de 10 a 19 cuadros; se dibujan como un punto con su estela, de blanco a amarillo, naranja y rojo, con una crucecita blanca al nacer.
- **Humo y música:** partículas dibujadas sobre la imagen terminada (en coordenadas de la imagen: sprite + (8, -16)). Enojado o furioso, cada 8 cuadros (furioso, cada 3) sale una bocanada de una oreja y después de la otra (los costados de la cabeza: columnas 4 y 20 del sprite, fila 4), que sube a 0,45-0,8 píxeles por cuadro, se abre para su lado, pasa por tres tamaños y de gris claro a gris oscuro y dura 32 cuadros (furioso 42, más oscura). Contento, cada 30-60 cuadros aparece una clave de sol (7 x 14 píxeles) arriba de la cabeza que sube 0,3 píxeles por cuadro meciéndose 3 píxeles para cada lado durante 90 cuadros; cada punto sale negro sobre un color claro y blanco sobre uno oscuro (así se ve también sobre el borde negro).
- **Formas de decir:** además del humor, cada frase puede tener su forma (`STYLES` y `CATEGORY_STYLE` en
  `src/game/android-mood.js`): **susurro** (la voz pasa a soplido: de cada ventana de 32 ms queda cuánto suena cada
  frecuencia, con la fase al azar y sin los graves; algunas frases de vigilar, de quieto y muy cerca de la salida),
  **amenaza** (medio susurro, más grave y lento, palabras separadas y una pausa antes de la última: el rencor),
  **grito** (saturado y brillante: otra siesta, a veces al despertarse) y **burla**. Las pausas y el ritmo se cambian
  palabra por palabra: la grabación se parte en palabras (silencios de 40 ms o más) y, si son largas, en los valles de
  volumen; cada humor estira las palabras con su ritmo (contento saltarín, asustado que se acelera, enojado golpeado con
  cada palabra separada) y cambia los silencios (enojado hace pausas largas y remata la última palabra; asustado apura
  todo). Riéndose, el volumen y el tono saltan 6 veces por segundo.
- **Subtítulo:** dos renglones de hasta 40 caracteres en el borde de abajo (filas 240-258 de la imagen), con las letras
  del juego de caracteres B que están en la memoria del juego y las acentuadas y signos que faltan dibujados igual, en
  el color del humor (celeste tranquilo, verde contento o riéndose, rojo claro enojado, rojo furioso, blanco asustado).
  Se agrega a la imagen terminada (`C64.overlays`); no toca la memoria del C64.

#### Cómo se animaban los sprites en la época (investigación) y qué se tomó

- **Cuadros por puntero:** en el C64 cada sprite tiene un puntero (los últimos 8 bytes de la pantalla) que elige un
  bloque de 64 bytes; animar es cambiar ese puntero recorriendo una lista de cuadros. El cambio no se hace en cada
  cuadro de pantalla: un contador de demora aparte del índice decide cuándo pasar al cuadro siguiente, y una tabla
  dice cuánto dura cada uno ([A C64 game, step 17](https://gamedev.net/blogs/entry/2250478-a-c64-game-step-17); [manual
  del C64, gráficos de sprites](https://www.commodore.ca/manuals/c64_users_guide/c64-users_guide-06-sprite_graphics.pdf)).
  Acá: cada brazo tiene su tabla de poses con su duración y su contador (`ARM_ANIMS`, `stepArm`).
- **Movimiento a 50 cuadros por segundo con fracciones:** las rutinas de la época actualizan una vez por cuadro (en
  la interrupción o al terminar la espera del cuadro) y llevan la posición con una parte fraccionaria (un byte más)
  para velocidades que no son píxeles enteros, con tablas de movimiento calculadas de antemano en lugar de cuentas
  ([interioridades del Chipdisk](https://raw.githubusercontent.com/c64scene-ar/chipdisk-nac-vol.1/master/chipdisk_internals.en.rst);
  [informe de TCD sobre animación de sprites](https://publications.scss.tcd.ie/tech-reports/reports.98/TCD-CS-1998-15.pdf)).
  Acá: posición con fracciones, velocidad y aceleración, y el flotar con una tabla de senos de 64 pasos.
- **Cuadros intermedios en lugar de repetidos:** para que un movimiento no salte se dibujan poses intermedias (y para
  un balanceo, poses entre los extremos) en vez de mostrar el mismo cuadro más tiempo
  ([animación de sprites, VCF East 2023](https://vcfed.org/wp-content/uploads/2023/05/2023_Sprite_Animation_-_VCF_East.pdf);
  [64bites, episodio 53](https://gumroad.com/l/64bites-ep053)). Acá: entre dos poses lejanas, las intermedias, dos
  cuadros cada una; la llama en dos tiempos y el balanceo de los brazos.
- **Sin cortes:** si el sprite cambia mientras el haz lo está dibujando, se ve partido; por eso se cambia fuera de la
  imagen (en el borde o en el retorno vertical) y, si hace falta, con dos bloques alternados
  ([ocho sprites, treinta y dos en pantalla](https://levelup.gitconnected.com/eight-sprites-thirty-two-on-screen-e46ce2db772f)).
  Acá: después de la espera del cuadro (`$724C`, borde de abajo) y en el bloque que no se ve.
- **Impossible Mission:** Dennis Caswell animó al agente con fotos paso a paso de atletas de un libro de la biblioteca
  (cuadro a cuadro, como rotoscopia) y lo armó con varios sprites de alta resolución de distintos colores; los robots
  son sprites multicolor que se deslizan y giran ([Wikipedia](https://en.wikipedia.org/wiki/Impossible_Mission);
  [C64-Wiki](https://www.c64-wiki.com/wiki/Impossible_Mission);
  [Evercade](https://evercade.co.uk/evercade-game-spotlight-impossible-mission-thec64-collection-1/);
  [la historia del C64 en doce objetos](https://www.goodreads.com/author_blog_posts/25283828-the-history-of-the-commodore-64-in-twelve-objects-4-impossible-mission)).
  Acá: poses clave pensadas como en una referencia de movimiento (gestos reconocibles a 12 × 21) y el movimiento
  secundario (brazo de atrás, llama según suba o baje).

### Tuerca y Nabla (modificación) — `src/game/cast.js`

Dos personajes más que viven con Centinela (ver el README: quiénes son y en qué se basan). No usan sprites: se dibujan
sobre la imagen terminada (`C64.overlays`) en coordenadas de la sala (X = imagen − 32, Y = imagen − 35; los pies de
quien está parado en la plataforma de la fila F quedan en 8F − 1), y sólo mientras corre el bucle de la sala (no en la
terminal ni en el ascensor).

- **Dónde están** (`pickHosts`, en `$3992`, cuando la torre de la partida ya está armada, con su semilla): todos al
  azar y espaciados. Las salas (sin la de Elvin ni los cuartos de claves) se mezclan: en una va la barra de Bulón
  completa, sola; de las otras, en `HOST_MIX` = 45 % no hay nadie, en 42 % hay uno y en 13 % dos, elegidos con
  `HOST_WEIGHT` (Centinela 5, Tuerca 4, Nabla, Pico y Chaveta 2, cada uno de la barra 1) entre los que pueden estar
  (Centinela, hasta 3 robots; Nabla, donde hay robots). Cada uno queda en `HOST_MIN` = 2 salas por lo menos (los que
  faltan van a salas vacías). Queda así: unas 39 de las 82 salas sin nadie, 32 con uno, 10 con dos y la de la barra;
  0,7 personajes por sala en promedio (antes eran 2,7 y sólo 2 salas quedaban vacías).
- **Ganchos:**
  - `$724C` (bucle de la sala), `$A248` (salir) y `$38D2` (partida nueva), los mismos que Centinela;
  - `$A6BD`: anota el programa con que arranca cada robot (A = comienzo, X = registro).
- **Tuerca camina y salta:**
  - Las plataformas por donde puede andar son las filas sólidas de la grilla de Centinela con dos filas libres arriba,
    entre las columnas 1 y 38.
  - Los saltos van de la punta de una plataforma a otra, hasta 6 filas para arriba y 12 para abajo, con un arco: la
    altura es una parábola y de costado avanza parejo o casi todo al principio (así se mete en el hueco del ascensor
    antes de subir).
  - Se guarda sólo un salto cuyo arco no toca ninguna plataforma con el cuerpo (14 × 16).
  - El camino entre plataformas se busca a lo ancho.
- **Nabla flota:** por la misma grilla de celdas libres que Centinela, a 0,4 píxeles por cuadro como máximo,
  acelerando de a 0,02. Va a la altura de la cabeza del agente, a 30-48 píxeles, sin encimarse con Centinela; si el
  agente se le acerca a menos de 26, se queda quieto.
- **Pistas de Tuerca:** lee los muebles de la sala al momento (contenido: pieza 0-35, `$FD` siesta, `$FC` reinicio, `$FF`
  nada, `$F0` revisado). Prioridad: la pieza más cercana al agente, una clave, un mueble vacío cerca, la puerta, un
  consejo. La puerta, si hay dos, es la del lado del ascensor más cerca del de la salida de la torre.
- **Escenas:** `tools/android/lines.json` → `castScenes`; cada renglón dice quién habla y, a veces, qué hace (`act`:
  `avanza`, `retrocede`, `reprograma`, `reprograma_tuerca`).
  - Mientras dura una escena, o mientras Tuerca o Nabla tienen algo pendiente, Centinela no empieza otra frase
    (`castLock`).
  - Se corta si el agente muere o si falta alguien.
- **Siesta:** Nabla se duerme mientras `$47` ≠ `$FF` en la sala de la siesta (sus "Z" las dibuja la terminal); Tuerca y
  Pico no. Al salir de la sala termina la siesta (al volver, `$47` cuenta desde la entrada, que no es una siesta); Nabla
  noqueado por los liberados sigue apagado hasta que se le pasa (ver "Las tarjetas de liberar").
- **La siesta y la lealtad (`napStep`, `obeysSiesta` en `src/game/gang.js`):** la siesta es una orden de la terminal y la
  obedecen los que todavía son leales. Antes sólo se dormían Centinela y Nabla; ahora también Chaveta y los cinco de la
  barra, pero sólo con lealtad de 0,6 o más (`LOYAL`): los que la perdieron siguen despiertos, y el menos leal lo dice
  ("La siesta es para los obedientes.": `{quien}_desvelado`, a los 70 cuadros). Centinela se duerme siempre, salvo liberado (se
  queda despierto y lo dice, una vez por siesta: `centinela_desvelado`); un liberado no obedece nunca. Los diablitos se
  duermen parados donde están, apenas pisan el piso (no en medio de un salto ni arriba de otro): cortan lo que hacían,
  cierran los ojos, cabecean, mueven la cola despacio y les salen "Z" de arriba de la cabeza. Dormidos cuentan como
  desmayados para todo lo demás (`faintUntil`): no ven, no hablan y nadie los ve. Al terminar la siesta se despiertan
  solos (y si a uno lo liberan en medio de la siesta, se despierta en ese momento).
- **El ataque de Nabla** (con los robots despiertos, `$47` = `$FF`, y el agente a 90 píxeles o menos):
  - aviso durante 50 cuadros: "!" arriba, el ojo cargándose y una mira de puntos hasta donde va a disparar;
  - el rayo va a ese lugar: si el agente está a 14 píxeles o menos, le da; si se movió, lo esquivó.
  - Si le da y `$9517` todavía es `LDA $D01E` (la opción "los robots no matan" apagada), un gancho en `$9517` salta a
    `$95C0` en la siguiente revisión de choques: la muerte del juego, igual que el choque con un robot.
  - Si no, el agente titila 36 cuadros con los colores de esa animación y vuelve a los suyos.
  - A Tuerca le dispara si ayudó al agente en los últimos 14 segundos y está a tiro (no si está escondido).
- **Reprogramar de cerca:** Nabla se acerca (por la grilla) a 24-52 píxeles del robot y tira el rayo recién a 64 o menos.
  Si cuando llega el rayo el robot se alejó a más de 80, no pasa nada ("Recalculando."). Al jefe lo reprograma igual:
  contento a la fuerza durante 650 cuadros, la banda de todos los colores y sólo frases amables; al pasársele, se enoja.
- **Tuerca herido** (por Nabla, o por el rayo de un robot: sprite 0 con los dibujos `$14`-`$17`, ensanchado, que le pasa
  por encima). En cuadros:
  - 0-47: titila con los colores del agente (gris claro y gris, después blanco y gris oscuro), con "rayos X" cada 8;
  - 48-95: se desintegra de a píxeles;
  - 96-119: se rearma, chamuscado;
  - 120-179: mareado (ojos en cruz, estrellitas);
  - 180-379: llora (lágrimas que caen hasta el piso).
  - Después se esconde de Nabla. Mientras está herido no habla (se le corta lo que decía) ni empiezan escenas.
- **El escondite:** los muebles tapan a Tuerca sólo donde tienen dibujo: en el rectángulo del mueble, un píxel del dibujo
  de Tuerca se pinta si en la imagen del VIC-II (`vic.frame`, sin lo que se dibuja encima) ese píxel es del color de
  fondo (`$D021`).
  - Elige el lugar entre los muebles de su plataforma: el medio (se asoma saltando por encima, hasta 20 píxeles) o un
    costado (se asoma por el borde, 7 píxeles afuera).
  - Tiene que taparle al menos el 70 % del cuerpo y estar lejos de lo que le da miedo.
  - Cada 150 cuadros se asoma: sale en 8, mira 34 y vuelve en 8.
- **Lleva al agente y señala (`startErrand`, `drawAim`):** si la pista es de un mueble que está a más de 36 y menos de
  260 píxeles, y Tuerca no está escondido, primero dice "¡Vení! ¡Seguime!" (`tuerca_seguime`) y camina (a 0,9 píxeles
  por cuadro, con los saltos de su ruta) hasta el costado del mueble más cercano a él (9 píxeles afuera, si entra en la
  plataforma); si iba a saltar, se queda. Al llegar (o a los 520 cuadros) señala y dice la pista; se queda quieto
  señalando hasta 160 cuadros después de empezar a hablar. Si en el camino se esconde, lo hieren, empieza una escena o
  tiene que actuar, deja el mandado y el mueble vuelve a la lista de pistas. Si el agente termina de revisar ese mueble
  mientras van (el juego le pone `$F0` y lo borra), deja el mandado y no dice la pista: ya no está. Señala sin brazo,
  con una manito que flota sola al lado del hombro, como en los dibujitos (`HANDS`): un puño de 2 × 2 píxeles con el
  dedo índice estirado (la de adelante, de 4 × 2: la mitad de las de antes), en la dirección más cercana a la del blanco (para adelante, si está entre 20° arriba y 29° abajo;
  en diagonal para arriba; para arriba, desde 60°; en diagonal para abajo). Ese brazo deja de dibujarse (`aimR`,
  `aimL`): el del lado de lo que señala, aunque Tuerca mire o camine para el otro. Señala con todo el cuerpo (ver
  "Señalar con las manitos", abajo): primero los ojos, se agacha y la mano toma envión, sale del hombro, se pasa y se
  asienta, el cuerpo se inclina un píxel hacia allá y el otro brazo se va para atrás; sostiene con toquecitos y al
  final la mano vuelve al hombro. Sobre el mueble titila una estrellita. También señala la puerta de la pista, el
  robot del que avisa y la terminal. (Antes era un brazo estirado desde el hombro, sin mano; se cambió a pedido.)

### Señalar con las manitos (modificación) — `src/game/hands.js`

Pedidos: "queda feo que señale con el brazo ... Podrás señalar con las manitos y los dedos, que se vean nada más las
manos sin brazo como flotando en el aire. que sea armónico como es el cuerpo de los personajes." y después: "Investigá
por internet cómo puede animar esa expresión con el cuerpo, de señalar sólo con las manitos." y, más adelante: "las
manitos de los robots que señalan hacelas la mitad más chicas". Lo usan Tuerca
(`drawAim` en `src/game/cast.js`), Chaveta y la barra de Bulón (`drawDevil` en `src/game/devil-art.js`; antes
señalaban con el brazo estirado).

Lo que se investigó:

- **Las fases de un gesto** (Adam Kendon, David McNeill): preparación, golpe (el "stroke", la única obligatoria), sostén
  después del golpe ("post-stroke hold") y retirada. Al señalar, la preparación es corta y el sostén dura mientras se
  habla ([la guía de anotación del laboratorio de McNeill](https://mcneilllab.uchicago.edu/analyzing-gesture/intro_to_annotation.html),
  [Kita, van Gijn y van der Hulst](https://escholarship.org/content/qt65t9872m/qt65t9872m.pdf),
  [el gesto y el habla](https://pmc.ncbi.nlm.nih.gov/articles/PMC2766498)).
- **La mirada se adelanta a la mano:** el que señala mira el blanco antes de mover la mano, y la mirada llega cuando la
  mano recién arranca; después mira al que escucha y vuelve al blanco
  ([PMC8548595](https://pmc.ncbi.nlm.nih.gov/articles/PMC8548595),
  [Scientific Reports](https://www.nature.com/articles/s41598-021-00476-3.pdf)).
- **Los principios de la animación:** la anticipación (un poquito para atrás antes de salir), pasarse y asentarse
  ("overshoot and settle": un gesto no gira y se frena en seco) y el peso de un miembro
  ([anticipación](https://Www.Wikipedia.org/wiki/Anticipation_(animation)),
  [pasarse y asentarse](https://origin-www.lynda.com/3D-Animation-tutorials/Overshoot-settle/2811343/2923305-4.html),
  [el peso de un miembro](https://origin-www.lynda.com/Animation-tutorials/Weight-physicality-limb/497768/537783-4.html)).
- **Las manos que flotan sin brazo** (como Rayman): la mano es lo que expresa; para que se lea como parte del
  personaje, sale del hombro, vuelve al hombro y se mueve con el cuerpo
  ([Rayman](https://en.wikipedia.org/wiki/Rayman_(character)),
  [Floating Limbs](https://www.tvtropes.org/pmwiki/pmwiki.php/Main/FloatingLimbs)).
- **En píxeles chicos:** la silueta clara, un borde que contraste con lo que hay atrás y la pose clave sostenida (los
  cuadros del medio, rápidos) ([Pixnote](https://pixnote.net/en/learn/animation),
  [Game Developer](https://gamedeveloper.com/art/5-tips-for-making-great-animations-for-2d-games),
  [WigglyPaint](https://wigglypaint.com/blog/pixel-art-animation-guide/)).

Cómo quedó (`aimPose`; los tiempos, en cuadros a 50 por segundo, y las distancias, en píxeles desde el hombro, en
`AIM`):

- **Preparación (4 cuadros):** los ojos ya miran el blanco (antes que la mano); el cuerpo se agacha un píxel y la mano,
  en el hombro, va un píxel para atrás.
- **Golpe (3):** la mano sale hasta 9 píxeles (6, más 3 de más; con las manos grandes eran 7: así queda el mismo aire
  entre el hombro y la mano) con una aceleración suave; el cuerpo (menos las patas)
  se inclina un píxel hacia lo que señala y el otro brazo se va para atrás (`aimRb`, `aimLb`, `pointRb`, `pointLb`).
- **Se asienta (4):** de 9 vuelve a 6.
- **Sostiene (mientras dure):** la mano flota (sube y baja un píxel) y cada 24 cuadros da un toquecito de 2 píxeles
  ("¡ahí!"); cada 70 cuadros, durante 14, los ojos miran al que escucha y vuelven al blanco.
- **Retirada (6, si se sabe cuándo termina):** la mano vuelve al hombro y el cuerpo se endereza.
- **La manito (`drawHand`):** la forma según el ángulo (`handKind`). Cada letra de `HANDS` es un píxel: la de adelante
  es de 4 × 2 (un puño de 2 × 2 y el dedo), las de las diagonales de 3 × 3 y la de bien arriba de 2 × 3. Antes eran
  el doble (de píxeles dobles, como los cuerpos: 8 × 4 la de adelante, con el pulgar); se achicaron a la mitad a
  pedido, y a ese tamaño con píxeles dobles no quedaba forma de mano. El borde va del color oscuro del personaje y, donde
  lo de atrás es de ese color, claro. Si más de un tercio de la mano queda sobre algo de su mismo color (la manito gris
  sobre la heladera gris), va de otro color: blanco, o gris claro sobre fondo blanco. Contra el borde de la pantalla,
  se acerca al hombro para no salirse.
- **Los diablitos:** señalan con la misma manito (del color de la piel, con borde negro). El brazo del lado de lo que
  señalan queda en el hombro (`pointR`, `pointL`). La mano apunta a `K.pointAt` (el agente, el mueble que le
  muestran, Nabla cuando le tiran una tuerca) si está de ese lado; si no, para adelante.
- **Un mueble que ya no está:** si lo que señalan es un mueble (`T.pointAt.f` en Tuerca, `K.pointAt.f` en los
  diablitos) y el agente lo termina de revisar (`$F0`: el juego lo borra), la mano se retira enseguida (los 6 cuadros
  de la retirada), sin la estrellita y sin quedarse quieto ahí (`dropGonePoint` en `src/game/cast.js`; en
  `stepChaveta`, `src/game/crew.js`). A un mueble que ya no está no lo señalan (`pointAt` no hace nada). Pedido:
  "cuando algún objeto se terminó de buscar y desapareció los robots asuman que ese objeto ya se juntó, o sea que no
  está más y no pueden señalarlo o hablar de ese objeto".

### La mente de los tres (modificación) — `src/game/mind.js`

- **Vivos mientras el agente revisa:** Centinela (`src/game/android.js`) y Tuerca y Nabla (`src/game/cast.js`) hacen su
  cuadro desde `$724C` y también desde `$98A6` y `$99B7` (el `LDA $43` después de la espera de los dos bucles de
  revisar), una vez por cuadro. Se verifican los bytes `20 6B 7F A5 43 F0 07` en `$98A3` y `20 6B 7F A5 43 F0 0C` en
  `$99B4`.
- **Memoria del agente:** para cada uno, si lo conoce (al empezar la partida, nadie), cuántas veces lo vio (cada sala
  nueva es otro encuentro) y si el jefe le pasó la cara (cuando Centinela lo ve por primera vez, lo registra para los
  tres). Lo que hace el agente queda con quién lo vio: revisar un mueble (`$9830`, con el mueble que tiene al lado),
  nada (`$98FA`) o una pieza (`$995C`) en ese mueble, una clave (`$9930`), la terminal (`$9D09`), una muerte (`$95DA`), un
  salto sobre un robot, un robot esquivado, el rayo de Nabla esquivado o recibido, las pistas de Tuerca. Centinela lo ve
  también por las cámaras (en cualquier sala). Cada uno se acuerda de lo más memorable que vio y todavía no dijo
  (muerte 6, pieza 5, esquivar o recibir el rayo 4, salto, terminal o clave 3, pista o nada 2, revisar 1; entre iguales,
  lo último), una vez cada cosa.
- **Los robots por su programa:** el comienzo de programa de cada robot (guardado en `$A6BD` al entrar a la sala, o el
  que le puso Nabla) se busca en la tabla `$2212`: cazar, disparar, patrullar o vigilar.
- **El color de un mueble:** el que más aparece en el rectángulo del mueble en la imagen del VIC-II (`vic.frame`), sin
  el color de fondo (`$D021`). El género, del artículo de su nombre ("la heladera" → "blanca").
- **La mirada** (en cuadros, a 50 por segundo): fijaciones de 40-150 en reposo, 60-160 escuchando, 25-70 hablando, 6-22
  con miedo y 90-220 concentrado; la sacada recorre el 55 % de lo que falta por cuadro (llega en 3 o 4); un salto
  grande (0,9 o más) parpadea con probabilidad 0,85 si no parpadeó en los últimos 20 cuadros. Parpadeos cada 176
  cuadros en reposo (17 por minuto), 115 hablando (26), 150 escuchando, 660 concentrado (4,5), 60 con miedo, entre la
  mitad y una vez y media de eso; cierra en 2, queda cerrado 1, abre en 3 (Nabla, siempre despacio: 12 cuadros).
- **Centinela:** la pupila es un píxel `c` en el visor (cinco lugares); entrecerrado, el visor pierde las dos puntas;
  bien abierto, suma una fila arriba y otra abajo. Si el agente pasa al otro lado, primero salta la pupila y 6 cuadros
  después gira la cabeza, con un parpadeo.
- **Tuerca:** cejas (4 píxeles por ojo, en las filas 2 y 3 de la cabeza), ojos de 4 x 4 sorprendido; la antena es un
  resorte (rigidez 0,22, amortiguación 0,16) que empuja la aceleración horizontal; respira 1 píxel cada 130-230 cuadros;
  se agacha 4 cuadros antes de saltar; la doble toma dura 66 cuadros (0-13 lo mira, 14-33 mira para otro lado, en el 34
  "!", ojos grandes y salto).
- **Nabla:** al cambiar de blanco la pupila se abre hasta 1,6 veces y vuelve (10 cuadros); escanea con una mira de
  esquinas de 4 píxeles y una línea punteada que la recorre en 25 cuadros.
- **Sonidos:** `src/game/robot-sfx.js` arma con ZzFX (`src/audio/zzfx.js`) ocho sonidos a 8000 muestras por segundo y
  los pasa a 4 bits (el volumen del SID, como las voces); suenan solos por el canal de las voces (sin subtítulo) o
  pegados antes de una frase.

### La familia: la jerarquía, la banda y la memoria de los muebles (modificación) — `src/game/crew.js`

- **Jerarquía:** Elvin (el Padrino) > Nabla (el segundo, el más inteligente; da las órdenes) > Centinela (el capo de la
  sala; le dice "señor Nabla") > Tuerca, Chaveta y Pico. Las escenas viejas en las que Centinela mandaba a Nabla se
  reescribieron; Nabla ya no dice "Error de cálculo" (cuando erra: "Disparo de advertencia.").
- **Dónde están:** al azar con los demás (ver Tuerca y Nabla, "Dónde están"; nunca en la sala de Elvin ni en los
  cuartos de claves).
- **Pico (el loro):** dibujo de 12 x 14 píxeles; P.y es la fila de las patas (la fila de abajo del dibujo,
  `MMMMM`: de -2 a 2 respecto de P.x mirando a la derecha, de -3 a 1 a la izquierda). Se posa sobre algo dibujado:
  al entrar a la sala se buscan los lugares sobre los píxeles de la sala (`drawnAt`: la pantalla de texto de `$4000`,
  el juego de caracteres que dice `$D018` —`$5000` en las salas— y la memoria de color; en multicolor, los puntos 00
  son el fondo): arriba de cada mueble (lo más alto, en el medio y cerca de cada punta) y en el piso de las plataformas
  lejos de los muebles; un lugar sirve si las patas del medio (de -2 a 1) apoyan sobre dibujo y ninguna (de -3 a 2) se
  mete en él, y si el cuerpo no toca una plataforma. Posado, cada 8 cuadros mira si sigue apoyado: si no (el mueble
  revisado se borró, se fue el ascensor), se espanta y vuela a otro lugar. Vuela por las celdas libres de la grilla
  (a 1,6 píxeles por cuadro). Ve al agente si está posado, despierto, sin comer ni bañarse, y el agente está a 120
  píxeles o menos en su piso: la misma plataforma que su lugar, o un tramo de la misma fila del otro lado de un hueco
  (un ascensor) si en las dos filas de arriba del piso no hay una pared en el medio. Avisa una vez y, si lo vuelve a ver
  pasados 1500 cuadros (30 segundos), otra vez. Hambre y sueño suben solos (comer: 150-250 cuadros; dormir: 450-750, o
  hasta que el agente se acerca a menos de 30 píxeles).
- **El loro mareado:** en el hombro suma lo que se mueve el hombro en cada cuadro, con memoria corta (x 0,95 por
  cuadro): si pasa de 30 (Centinela a más de 1,5 píxeles por cuadro un rato), aletea para no caerse y, cada 450 cuadros
  como mucho, le pide que se quede quieto ("¡Quieto, jefe!").
- **Pico, lastimado:** el manotazo de Centinela (el brazo del hombro donde está: la animación `swat`) o el rayo de
  Nabla lo sacan de donde esté; sale dando vueltas (el dibujo se da vuelta cada 4 cuadros), pierde 6 plumas (caen
  despacio, hamacándose), queda asustado 220 cuadros y después triste 1300 (la cabeza gacha, no canta). Qué hace
  después (callarse, ayudar) lo decide su lealtad (ver "La pandilla"). Si a Centinela le agarra una rabieta con el loro
  en el hombro, el loro se agarra: aletea, con miedo, y a los 8 cuadros le pide "¡Quieto, jefe!". Cuenta el sacudón
  (`spinT`: suma `SHAKE.up` = 1,5 por cuadro de rabieta y, si no, baja de a 0,1): una rabieta (36 cuadros, 54) la
  aguanta; pasados 80 (`SPIN_LIMIT`: dos rabietas seguidas, furioso) se marea (un "@" arriba de la cabeza) y se escapa
  (`escapeSpin`), a la suerte con pesos: a otro lugar de la sala lejos del jefe (2), fuera de la pantalla por la puerta
  más cercana (0,8; 3 si ya se mareó en los últimos 3000 cuadros: queda fuera de la sala hasta la próxima) o a la cabeza
  de Tuerca, si está y no está escondido ni lastimado (1,6; 3 si Pico ya se pasó de su lado). En la cabeza de Tuerca es
  un refugio: se queda 450-750 cuadros aunque lo mire el jefe, sin dar pistas ni charlar, y Tuerca lo consuela
  ("Tranqui, Pico. Acá nadie patalea."). Si no se fue con Tuerca, Centinela a veces lo comenta ("¡Volvé, Pico! ¡No era
  con vos!"); si se mareó hace menos de 1500 cuadros, no vuelve a hacerle el reporte mientras el jefe siga con la
  rabieta.
- **El loro amigo:** saluda al agente ("¡Amigo!"); cada 900 cuadros vuela al mueble que tiene una pieza o una clave (el
  más cercano al agente; el contenido sale de la tabla de la sala) y se para arriba gritando "¡Acá! ¡Acá!" con un "!";
  avisa si hay un robot a menos de 48 píxeles del agente en su piso; y si Tuerca está a menos de 140 píxeles (y no está
  escondido ni lastimado), se le para arriba de la cabeza: la fila 2 del dibujo de Tuerca, al lado de la antena
  (izquierda + 4 o + 10), con la misma cuenta de dónde se dibuja Tuerca en ese cuadro (`tuercaBox`: el temblor, el
  salto, la respiración). El hombro de Tuerca tiene 2 píxeles y la cabeza justo encima: ahí no hay dónde pararse.
- **Pico delata:** si está Centinela, vuela a su hombro: persigue el hombro (rehace el camino cada 12 cuadros si se
  corrió más de 16 píxeles; a 2,6 píxeles por cuadro, a 3 cuando está cerca, y derecho a menos de 36), se para y le
  avisa (se enoja: ánimo "soplo"; si está Nabla, el contrato). Si sólo está Nabla, a él. Si no hay jefe, vuela a la
  puerta más cercana, sale de la pantalla y llama a Centinela (`an.summon`): a los 750 cuadros (15 segundos) aparece
  teletransportado al lado de esa puerta, con el loro en el hombro. Si el agente se va antes, el soplo queda guardado: el
  próximo jefe que lo vea ya lo sabe (Centinela al saludar, Nabla al escanearlo).
- **En el hombro y en la pinza:** el loro se dibuja con la posición de Centinela que se ve en ese cuadro (`a.vis`): el
  bucle de la sala corre en el borde de abajo (líneas 256-287), cuando el VIC-II ya dibujó la imagen con lo que se
  escribió en el cuadro anterior, y lo que se dibuja encima va con eso (si no, el loro iba un cuadro adelantado: hasta 2
  píxeles). El VIC-II muestra el sprite desde la línea siguiente a su Y: la primera fila del dibujo está en Y - 50 de la
  sala. Los hombros son la fila 8 del dibujo (columnas 2-4 y 8-10 con la articulación del brazo, de a 2 píxeles): las
  patas van en la fila 7, en x = izquierda + 7 o + 19 (el hombro del brazo "lejano"); si Centinela se da vuelta, salta al
  otro hombro en 10 cuadros. La galletita: Centinela levanta el brazo "cercano" (la pinza en la fila 2, columnas 10-11);
  el loro se para arriba de la pinza (x = izquierda + 22 o + 4) y la galletita va delante de su pico.
- **El teletransporte:** 0-19 cuadros una columna de luz que titila y chispas que suben; 20-54 el cuerpo se arma de a
  píxeles con una línea de escaneo; 55-69 un destello en anillo. En las salas con 4 robots (sin el sprite 7 libre)
  Centinela se dibuja aparte, sobre la imagen terminada, en el mismo lugar donde lo mostraría el sprite.
- **La bañera** (`$0C`, 6 x 4 caracteres): un bloque macizo abajo con el borde 22 píxeles debajo de lo alto del mueble,
  y la canilla y la ducha arriba. Si el loro la ve (posado, en su plataforma y cerca) y hace más de 1500 cuadros que no se
  baña, vuela al borde, lejos de la canilla, se mete 5 píxeles (lo que queda abajo del borde y sobre el dibujo de la
  bañera no se dibuja), chapotea 200-280 cuadros (gotas, olas en el borde, "chapoteo") y sale al borde a sacudirse (45
  cuadros). Si el agente se le acerca a menos de 18 píxeles, sale enojado.
- **Las primeras palabras de la partida:** hasta que Centinela termina de presentarse (`an.firstWords()`: todavía no
  se presentó, o está diciendo la presentación) sólo habla él, con el ánimo neutro (al presentarse el ánimo vuelve al de
  fábrica y las reacciones que tenía se descartan). En la primera sala está siempre (`an.firstRoomHost`; con 4 robots,
  dibujado aparte). Los demás no hablan ni hacen ruiditos (`an.say` y `an.sfxPlay` no los dejan), no empieza ninguna
  escena y Nabla no ataca ni reprograma; lo que dicen al verlo por primera vez se encola con `keep` (no se vence
  mientras tanto) y sale antes que cualquier escena o ataque. La escena "chisme" ("ese es el intruso del que le
  informé") pide que Centinela ya lo haya visto en otra sala (dos encuentros o más).
- **La pandilla** (`src/game/gang.js`): roles (Elvin jefe, Nabla lugarteniente, Centinela soldado, Pico campana,
  Chaveta aspirante, Tuerca el nuevo; en la barra, Bulón cabecilla, Clavija estratega, Remache pesado, Tornillo payaso,
  Perno seguidor). Lealtad de 0 a 1 por miembro (empieza en Tuerca 0,4, Pico 0,85, Chaveta 0,95, Bulón 0,8, Clavija
  0,7, Remache 0,9, Tornillo 0,65, Perno 0,75), miedo y rango (Bulón 1, Clavija 0,75, Remache 0,5, Tornillo 0,3, Perno
  0,15; un golpe de un jefe lo baja 0,1 y que lo callen a gritos, 0,08):
  un golpe de un jefe la baja 0,25; el rayo de un robot, 0,08; ver un castigo, 0,05; que lo callen a gritos, 0,06; que
  lo reten porque lo buchonearon, 0,04; un premio la sube 0,1. Leal desde
  0,6; "traidor" (del lado del agente) abajo de 0,3; en el medio, duda. Vigilado: Centinela o Nabla despiertos a 160
  píxeles o menos. El que duda o se pasó de lado no buchonea: si lo vigilan se calla (y es una falta: no colabora); si
  no, el traidor ayuda (Pico: el mueble con algo, los robots, la cabeza de Tuerca; Chaveta: "Psst... acá hay algo").
  Con 0,1 o menos ("perdió toda la lealtad") se rebela: sale a desarmar robots y a atacar a Nabla, como los liberados
  con su tarjeta, que quedan en 0 y ayudan aunque los vigilen (ver "Las tarjetas de liberar"). La siesta sólo la
  obedecen los leales (ver "La siesta y la lealtad").
- **El desquite** (cada 15 cuadros, como mucho cada 900): Centinela furioso, o enojado con la ira en 0,7 o más, y un
  miembro a 44 píxeles o menos de su centro (que no esté volando ni lastimado hace menos de 900 cuadros): un 35 % de
  manotazo. Nabla, si se enojó dos veces o más en 900 cuadros y sigue enojado, y un miembro a tiro (90 píxeles): un
  35 % de rayo (el ataque de siempre, apuntado al miembro). A Tuerca el manotazo no lo electrocuta: empieza en el mareo.
  Después del golpe responde (Hirschman): leal, aguanta; si duda, aguanta si lo vigilan y protesta si no; si se pasó
  de lado, protesta si lo vigilan y se va si no (Pico se va de la sala; Tuerca y Chaveta se esconden).
- **No colaborar:** una falta (como mucho cada 1500 cuadros por miembro). Si la vio Nabla, la castiga él: va hacia el
  miembro (`hunt`) y le dispara a tiro. Si la vio Centinela: "¡Eso no se hace!" y, con Nabla en la sala, se la reporta;
  sin Nabla, va a la terminal de seguridad más cercana (`an.callNabla`: la celda de enfrente de la terminal, en su
  piso), teclea 100 cuadros (los brazos `typing`), suena el timbre y a los 70 cuadros llama: Nabla llega a los 500
  cuadros (10 segundos) en la celda libre más cercana a la terminal, se arma en 45 cuadros (cada vez más puntos y una
  línea de luz que baja) y va a castigar. Tuerca: cuando ayuda al agente con Centinela mirando, Centinela lo nota un 45 %
  de las veces (Nabla ya le dispara solo si lo ve ayudar).
- **Saltarles por arriba:** el agente en el salto mortal (las poses $10-$1B), saltando desde el piso del miembro (6
  píxeles), a menos de 26 píxeles, o uno de la banda saltando (`cast.extra.jumpers`: Tuerca, Chaveta, la barra) desde
  el piso del miembro, con los pies más de 14 píxeles arriba de los del miembro y a menos de 16 de costado (no cuenta
  el salto para subirse a su cabeza ni para bajarse): se agacha 22 cuadros. Tuerca y los diablitos bajan la cabeza (un
  píxel por cuadro cada dos, hasta 3; se dibuja primero el cuerpo y encima la cabeza, sin el cuello) y los pies no se
  mueven; aprietan los ojos y se tapan la cabeza (los diablitos, con los brazos doblados arriba); Pico se achata con los
  ojos cerrados. Si el que saltaba cambió de lado (pasó por arriba) y el miembro estaba enojado antes de agacharse (si
  fue el agente, también si es leal; si fue uno de la banda, también Remache, Bulón y Chaveta: `cast.extra.grumpy`), el
  gesto: el puño 40 cuadros y "#@$%!" (como mucho cada 300 cuadros).
- **Callarlos a gritos:** la charla de los de abajo (lo que se encola con `chat`: cantar, reírse, los chistes, los
  insultos, los apartes; las escenas de la barra sin los jefes cuentan 0,6; los cantos y las risas solas, 0,5) se anota;
  cada 10 cuadros, con Centinela despierto (no reprogramado, sin escena, sin siesta, sin estar llamando ni llegando),
  cuenta lo de los últimos 1000 cuadros de los que oye (a 200 píxeles o menos): si uno llega a 3,5, o entre todos (dos o
  más) a 5,5, los calla a gritos (`centinela_calla_<quién>` o `centinela_calla_todos`, con la forma "grito"; como
  mucho cada 1500 cuadros). Los callados no charlan 900 cuadros (se les borra la charla encolada); al decirlo, se
  agachan 24 cuadros, se asustan 90 y después quedan tristes 500, con "..." arriba de la cabeza.
- **La barra de Bulón** (`src/game/barra.js`, `src/game/devil-art.js`): cinco diablitos con el dibujo de Chaveta (sin
  sombrero, la fila 2 es la de arriba de la cabeza) y sombreros: galera (filas -5 a 1), moño (-1 a 1), gorra con
  visera hacia donde mira (-1 a 2), gorrito con hélice (-3 a 1; la hélice gira cada 2 cuadros si se mueve o está
  contento, cada 8 si no) y bombín (-2 a 1). Los colores de piel (violeta, rosa, naranja, verde y celeste; Chaveta rojo)
  tienen reemplazos elegidos para que los seis queden distintos en cualquier fondo. Aparecen separados, cada uno de
  guardia en su puesto: los lugares donde un mueble lo tapa al 70 % o más (los costados de los muebles anchos, arriba de
  los bajos; medido en los caracteres de la sala, `drawnAt`, porque al entrar la imagen del VIC-II todavía no terminó de
  dibujarse), elegidos para que queden lejos unos de otros y del agente; ya escondidos (el que no tiene un mueble que lo
  tape, parado de guardia). La barra completa está en una sola sala (sin nadie más) y cada uno, suelto, en alguna otra.
  - **La guardia y la charla:** las ganas de charlar suben 0,0007 por cuadro por lo sociable (Tornillo 1,4, Clavija 1,3,
    Perno 1, Remache 0,8, Bulón 0,6); al llegar a 1, deja el puesto y va a buscar a otro (si hay una charla armada, se
    suma; Perno busca al que manda; el enamorado de Clavija, a ella; si no, al más cercano), que sale de su escondite. La
    charla dura de 420 a 720 cuadros: por turnos (cada 90-150 cuadros), cada uno lo suyo (el chisme, el chiste, el rango,
    la torre para mirar, el coqueteo, el desafío, los insultos a Pico, el eco de Perno). Charlando, distraídos, sólo ven
    al agente a menos de 40 píxeles. Si un jefe despierto está a 160 píxeles o menos de la charla (como mucho cada 600
    cuadros), los reta (`centinela_reta_charla`, `nabla_reta_charla`): cada uno pierde 0,04 de lealtad, se asusta 70
    cuadros y queda triste 300, y vuelve corriendo a su puesto (las ganas de charlar, en -1 a -1,5).
  - **La alarma:** el que ve al agente (una vez cada 1800 cuadros) se enoja ("!", 90 cuadros de enojo, el puño) y en el
    acto el que manda (el de más rango de los que están, `leaderOf`; si no hay, él mismo) elige al que corre a avisarle
    al jefe (Perno, Remache, Tornillo o Clavija, el primero leal; si no hay otro, el mismo que manda) y manda a todos los
    demás a cubierto (`*_alarma`). Si el que manda no es leal, se hace el que no vio y un leal va igual a buchonear.
  - **A salvo:** la distancia de huida (Perno 96, Bulón 72, Clavija 64, Tornillo 54, Remache 36 píxeles; con un jefe a
    26 píxeles o menos, la mitad; con dos o más de la barra a 40, el 80 %). Cada uno prueba sus lugares en orden (Bulón:
    abajo de un jefe, un mueble, lejos; Clavija: jefe, lejos, mueble; Remache y Tornillo: lejos, jefe, mueble; Perno:
    mueble, jefe, lejos): abajo de un jefe es la plataforma debajo de Centinela o de Nabla, a 9 píxeles del otro lado que
    el agente (y a más de la mitad de su distancia de huida del agente); el mueble, en su plataforma, si el agente no
    está en ella o está a más de 1,2 veces su distancia de huida; lejos, la punta de plataforma (a la que llega) más
    lejos del agente. Nunca un lugar al que tenga que pasar al lado del agente (si el agente está en su plataforma, sólo
    hacia su lado: hasta el lugar o hasta el primer salto del camino). Abajo de un jefe, si el jefe se mueve, lo sigue
    cada 25 cuadros; detrás de Nabla se dibuja antes que Nabla (el triángulo lo tapa). La seguridad (0 a 1): 0,4 más la
    distancia al agente menos la de huida (en centésimos, de -0,6 a +0,45), +0,15 en otra plataforma, +0,25 escondido,
    +0,35 con un jefe al lado y +0,07 por cada compañero cerca (hasta 0,2). Con 0,55 o más, cada 240-500 cuadros insulta
    (`*_insulta`; con el jefe al lado, `*_seguro`; Clavija, a veces el piropo con corazones). Si el agente se acerca más
    que su distancia de huida, se escapa a otro lugar (`*_huye`). Pasados 600 cuadros sin el agente a menos de 150
    píxeles, se calma y vuelve a su puesto.
  - **La torre:** el de abajo va a su lugar y se queda quieto; el otro se pone al lado (a 12 píxeles), se agacha 4
    cuadros y salta 16 cuadros a la fila de arriba del sombrero del de abajo (`devilHeadSpot`), que baja la cabeza un
    píxel por el peso. Para llegar más alto busca, en las plataformas más bajas a las que llega el de abajo, un lugar al
    costado de la de arriba (hasta 60 píxeles) desde donde el arco del salto (`nav.arc`, el mismo de los saltos entre
    plataformas) pase sin tocar nada, con la de arriba hasta 50 píxeles más alta que los pies del de arriba. Si el de
    abajo se agacha, salta, se esconde o lo lastiman, el de arriba se cae (un salto corto hacia un costado).
  - **El rango:** Tornillo salta por arriba de otro de la barra (o de Chaveta) que esté libre a 10-50 píxeles en su
    plataforma, con un arco de 30 píxeles (26 o 22 si el techo es bajo), 24 cuadros.
  - **El grupo** (cada 20 cuadros): Perno se acerca un 2 % a la lealtad del que manda y, si el que manda se ríe, se ríe
    25 cuadros después. El desafío de Clavija (`gang.challenge`): si ya tiene más rango que Bulón,
    queda 0,05 arriba y Bulón 0,2 abajo del de ella; si no, junta 0,04.
  - **Remache y Pico:** insultos (como mucho cada 700 cuadros), la persecución (600 cuadros; un manotazo de 12 píxeles
    de alto si Pico está a su alcance, y si no, la torre), la gorra (Pico se la lleva en el pico y a los 450 cuadros se
    la tira desde arriba: cae hacia la cabeza de Remache; si a Pico lo lastiman o se va, se le cae al piso y Remache la
    va a buscar), Pico en la cabeza de Remache (hasta 4 saltos de Remache o 200 cuadros), los soplos con Centinela (como
    mucho cada 2200 cuadros: el buchoneado pierde 0,04 de lealtad y el buchón gana 0,03) y la preocupación cuando
    lastiman al otro (a los 90-100 cuadros).
  - **El bullying a Tuerca** (cada 60 cuadros, un 50 %, como mucho cada 1800-2700): si Tuerca no está escondido ni
    herido, no hay escena, Nabla no está a 160 píxeles y el agente no está a 80, hasta cuatro de los disponibles (los de
    guardia salen) lo rodean (a 16 y 30 píxeles) y, de a uno cada 50 cuadros (el reloj se para mientras esperan turno
    para hablar), el que lo encabeza (Remache, si está) lo insulta, Tornillo lo imita y se ríe, el empujón (Tuerca sale 16
    píxeles para atrás, con la antena bamboleándose), Clavija el chisme, Perno se suma, Bulón lo aprueba y Tuerca llora
    (las lágrimas), se esconde 400 cuadros y pierde 0,05 de lealtad y 0,04 de rango (los que lo acosaron ganan 0,02).
    Mientras tanto Tuerca no decide nada (`frozenUntil`: duro del miedo). Si el agente se acerca a uno a menos del 80 %
    de su distancia de huida, se escapan (a salvo) y Tuerca le agradece; Nabla cerca lo corta; Pico, si es traidor, lo
    defiende y se termina; si no, a veces repite el insulto.
  - **El coqueteo de Clavija** (en las charlas o de guardia, como mucho cada 700 cuadros): elige a quién (Centinela
    pesa 3, Tuerca 2, los demás 1), va a su lado (a 18 píxeles; si vuela, en la plataforma de abajo, a 10), guiña un ojo
    (40 cuadros), tira un beso (la boca redonda, la mano a la boca, tres corazones) y dice lo suyo (`clavija_coquetea` o
    el de cada uno). La convence con la probabilidad de cada uno (Perno 0,9, Remache 0,85, Tuerca 0,8, Centinela 0,7,
    Chaveta 0,65, Pico 0,6, Bulón 0,55, Tornillo 0,5, Nabla 0,12) por 0,75 + la mitad de su rango (hasta 0,97). Si lo
    convence: Centinela (ánimo "coqueteo": +0,3 de alegría, -0,2 de ira; corazones; 0,06 de rango para ella) la perdona
    si iba a llamar a Nabla por ella, o si no (un 70 %) reta a Bulón (-0,12 de rango); Nabla (+0,12), los ojos de corazón
    150 cuadros y deja de cazarla; Tuerca, colorado, le dice dónde está el agente y ella corre a buchonearlo; los de la
    barra, colorados, la buscan a ella para charlar 900 cuadros (+0,03; si es Bulón, -0,04 para él); Chaveta se desmaya.
    Si no, ella hace puchero.
- **Pico, sin demora:** al ver al agente, el "!" y el "¡Intruso!" (primero en la fila, sin el graznido antes) en el acto,
  y a los 8 cuadros sale volando (antes 50); el vuelo para avisar es más rápido (2,6 a 3,6 píxeles por cuadro) y el soplo
  se entrega apenas llega al hombro. Mientras Centinela se presenta (las primeras palabras), no lo delata.
- **El contrato** (Nabla): el robot más cercano a cazar (un programa de `cazar` de la tabla `$2212`, como cuando
  reprograma) y su próximo ataque a 200 cuadros o menos.
- **Chaveta (el diablito, sin cuernos ni tridente):** 14 x 16 píxeles (7 columnas dobles; las dos de arriba vacías):
  piel roja, panza más clara, barbita, orejas en punta, ojos amarillos con la pupila de una raya, pezuñas y la cola (7
  puntos que ondulan, más rápido cuando se ríe, y la punta de flecha). Camina y salta como Tuerca (las mismas plataformas y saltos) y se
  esconde detrás de los muebles igual que él (los muebles lo tapan donde tienen dibujo). Ve sólo su plataforma (el
  tramo de piso donde está parado). Sale de golpe cuando el agente llega a su plataforma (una vez por visita), corre por
  su plataforma hasta donde está el jefe y le avisa; el jefe lo festeja (se ríe) o lo despacha (se desmaya: 110 cuadros).
  La risa malvada dura 70 cuadros (los puños arriba en dos tiempos, saltitos, "JAJA") y tiene su voz ("malvado": más
  grave y lenta, con el temblor de la risa).
- **Chaveta llama desde una terminal:** si te descubre y no hay ningún jefe (ni Centinela dormido en la sala), busca la
  terminal de seguridad (`$02`, 3 x 3) más cercana a la que puede llegar caminando y saltando, corre, teclea 120
  cuadros (la pantalla de la terminal titila con un "!" y salen ondas de llamada), suena el timbre y llama a Centinela:
  a los 500 cuadros (10 segundos) aparece teletransportado al lado de la terminal y Chaveta corre a contarle. Si no hay
  terminal, o el agente se va antes, el soplo queda guardado. Favores
  (de las escenas): vigilar el mueble de su plataforma más cerca del agente (900 cuadros) o seguir al agente por su
  plataforma (700). La estima de cada jefe sube con cada soplo.
- **La memoria de los muebles** (`src/game/mind.js`): al entrar a una sala se registra lo que tiene cada mueble
  (pieza 0-35, clave `$FC`/`$FD`, nada `$FF`; `$F0` es "ya revisado"). El contenido se lee de los datos de la sala: el
  juego copia el contenido a una tabla propia al entrar (`$A504`-`$A5B4`: de a 6 bytes desde `$4F55`, con el contenido
  en `$4F5A`) y, al terminar de revisar, escribe `$F0` en esa tabla y en los datos de la sala (`$9B28`-`$9B36`). Cada
  personaje se acuerda de lo último que vio en cada mueble; los que ven al agente revisarlo (los que están, despiertos;
  Chaveta, si el agente está en su plataforma) no se sorprenden, y los demás descubren después lo que falta.
- **El mueble revisado ya se juntó** (`an.isGone`: el contenido es `$F0`; se lee de la sala una vez por cuadro): nadie
  habla de él como si estuviera. Las frases de las clases `que_es`, `revisando` y las pistas de Tuerca
  (`pista_pieza`, `pista_siesta`, `pista_reinicio`, `pista_vacia`; `PRESENT_KINDS` en `src/game/android.js`) no salen
  de un mueble así, ni lo que se dice de qué es, de qué color y para qué sirve (`describe`). Lo que ya pensaron y espera
  su turno lleva el mueble del que habla: en Centinela, en sus datos (`{ f }`: el comentario del mueble, "¡Dejá ese
  inodoro!", y de qué color es); en Tuerca, Nabla y la banda, `about` en la cola (`queue` en `src/game/cast.js`). Si
  cuando le toca hablar el mueble ya no está, no lo dice. Tuerca deja el mandado, Pico no se posa arriba a gritar
  "¡Acá!" y Chaveta deja de vigilarlo. Tampoco le muestran al agente el mueble que está revisando en ese momento
  (`an.beingSearched`: la pose de revisar, `$3F` = `$0F`, y el último que empezó a revisar). Las del recuerdo sí se
  dicen ("En la heladera había una pieza.", `tenia_`, `falta_`, `recuerda_`): ya se juntó.

### Las tarjetas de liberar (modificación) — `src/game/freedom.js`

Pedido: tarjetas como la de la siesta, una por personaje, que al cargarlas en una terminal lo liberan de las órdenes:
pierde la lealtad a Nabla y defiende y ayuda al agente (hasta el loro). Los liberados, y los que perdieron toda la
lealtad, desarman los robots del juego (que dejan de funcionar) o atacan a Nabla. Está con la banda (`src/game/crew.js`).

- **El dibujo (`src/game/card-art.js`, propio):** 48 × 24 píxeles de un bit, los 18 caracteres del cartel de las claves
  (6 columnas y 3 filas). A la izquierda, el personaje (22 × 24) con lo que lo distingue: la antena, el visor y la banda
  de Centinela; la tuerca en la panza de Tuerca; la cresta, el pico curvo y la cola de Pico; el sombrero o el peinado de
  cada diablito (Chaveta sin sombrero, la galera de Bulón, el moño de Clavija, la gorra de Remache, el gorrito con hélice
  de Tornillo, el bombín de Perno). A la derecha, un candado abierto con rayitas (20 × 24). `cardBytes` arma los 144
  bytes: el carácter g es la parte de la fila `g / 6` y la columna `g % 6`, bit en 1 = tinta (el juego los invierte al
  dibujar: queda tinta oscura sobre el papel blanco del cartel).
- **Dónde están:** al armarse la torre se eligen 9 salas distintas (sin las de Elvin ni las de las claves) que tengan
  algún mueble revisable vacío, al azar con la semilla de la partida (`seed ^ $7A2D51`); en cada una, la primera vez
  que se entra, un mueble revisable sin nada (`$FF` en `$4F5A + 6k`) y sin otra tarjeta. Si no queda ninguno, la
  tarjeta pasa a otra sala de la torre.
- **El cartel (V):** la tabla de muebles de la sala está en `$4F55` (6 bytes por mueble; el contenido, en `$4F5A + 6k`).
  Al terminar la barra, `$98F1` guarda `6k` en `$EA` (`STX $EA`) y, si el contenido es `$FF`, salta a `$99D6`, el
  cartel de "Nothing here." (`$98FA`: `JMP $99D6`). Si en ese mueble hay una tarjeta, el gancho de `$98FA` copia los
  144 bytes del dibujo a `$5000` y sigue en `$9956`, el camino de las claves: `JSR $9B83` invierte los caracteres y los
  dibuja con el mapa de `$99F1`, y `JMP $99B4` espera mientras se empuje arriba. No pasa por `$9930`, así que no suma al
  contador de claves. Al soltar, `$99CD` borra el cartel y `$99D0` (`LDX $EA / JSR $9B28`) marca el mueble como
  revisado (`$F0`), como siempre (si muere mientras tanto, `$99BB` hace lo mismo y sigue con la muerte). Antes de
  instalar se verifican los bytes de `$98F1`, `$9956`, `$99B4` y `$A6BD`. Centinela no comenta "no había nada" (su
  gancho de `$98FA` pregunta `an.cardHere`). Al verla, Tuerca se entusiasma (más si es la suya: "¡Mi tarjeta! ¡Con eso
  quedo libre!") y Centinela se enoja (más si es la suya: "Esa es mía. Devolvela. Por favor.").
- **Cargarlas:** en la terminal de comandos, `LIBERAR <NOMBRE>` (también `LIBERA`, `LIBRE`, `FREE`, `TARJETA`,
  `TARJETAS`, con o sin "A"; el nombre con o sin tilde, o `LORO`, `ANDROIDE`, `JEFE`) o `LIBERAR TODOS`; sin nombre,
  dice qué tarjetas tiene el agente y quiénes ya son libres. Está en la ayuda (`/HELP`), `ESTADO` lo dice y al abrir la
  terminal avisa cuántas tarjetas tiene. Sin la terminal de comandos (la opción apagada), las tarjetas se cargan solas
  al usar cualquier terminal (`$9D09`). Liberar (`free` en `src/game/gang.js`) pone la lealtad y el miedo en 0, y el
  liberado ya no recibe premios, no se acomoda a lo que hace el grupo y no obedece la siesta. Cuando está en la sala
  (ahora o en la próxima) lo festeja con chispas, notas y una musiquita (`liberado`) y lo dice ("¡Libre! ¡Libre! ¡Ya no
  tengo miedo!").
- **Quiénes se rebelan:** los liberados y los que perdieron toda la lealtad (0,1 o menos: `REBEL`); unos y otros salen a
  misiones. Los liberados, además, ayudan al agente aunque los miren (Pico, Chaveta y los de la barra le dan pistas
  delante del jefe); los otros, sólo a escondidas. Centinela liberado
  tiene la banda verde, nunca está enojado ni asustado (contento), no vigila ni reparte latigazos, no llama a nadie y no
  se duerme con la siesta.
- **Las misiones (`direct`, cada 20 cuadros):** a cada robot que nadie está desarmando le toca el rebelde libre que llega
  antes (los que caminan, por las plataformas con su ruta; Pico y Centinela, en línea recta). Si no quedan robots, uno
  sale contra Nabla (como mucho uno cada 90 cuadros). La misión se corta si el rebelde se va, se desmaya, se duerme o
  cambia la sala. Al salir a desarmar, cada uno lo avisa una vez por sala (`{quien}_va_desarmar`: "¡Voy a desarmar los
  robots!", con su forma de hablar; puede esperar su turno 6 segundos, por si recién lo liberaron y lo está
  festejando). Centinela, la primera vez en la sala, termina lo que está diciendo antes de salir: el manotazo es rápido
  y si no, el aviso llegaba tarde; "Robot: fuera de servicio." lo dice al darle, no al salir.
  - **Desarmar un robot:** los que caminan (Tuerca, Chaveta y la barra) van corriendo (1,4 píxeles por cuadro, con los
    saltos de su ruta) hasta el costado del robot; si no hay camino o no llegan en 900 cuadros, lo dejan (y no lo
    intentan con ese robot por 900 cuadros). Al llegar lo frenan (en cada cuadro escriben `$BF`, el último comando de
    esperar, en `$57`) y lo desarman en 40 cuadros (`WORK`), con chispas, ruido de destornillador y los brazos que no
    paran. Pico vuela arriba del robot y lo picotea; Centinela vuela hasta el robot (a 2,2, `an.goSwat`) y, a 22
    píxeles o menos, le da el golpe (ver "El golpe de Centinela"). Mientras lo desarman (los que caminan y Pico), al
    robot le asoman los cables por el cuello: uno más cada 10 cuadros, para un costado y para el otro, cada vez más
    afuera, colgando sobre el hombro y moviéndose. También le saltan los tornillos, uno cada 10 cuadros hasta 4.
  - **El robot desarmado (V: `$54`, `$8EE3`):** se saca de la lista de la sala. El último registro (`$55 + 6L`, 6
    bytes) pasa al lugar del que se saca, con su sprite (la posición en `$D000`+, los bits de `$D010`, `$D017`,
    `$D01B`, `$D01C` y `$D01D`, el color en `$D027`+ y el puntero en `$43F8`+) y el programa que le haya puesto Nabla;
    `$54` baja 6 (`$FF` si no queda ninguno) y se apaga en `$D015` el sprite que sobra. El intérprete recorre los
    registros desde `$54` para abajo, así que el robot deja de existir para el juego: no se mueve, no dispara y no
    choca. El dibujo se parte (ver abajo). La sala se acuerda (por el lugar original del robot en la lista): al
    volver, o al morir el agente, `$A6BD` arma los registros otra vez y el gancho los vuelve a sacar; los pedazos siguen
    en el piso.
  - **Las piezas y los cables:** pedido: "mejorá cuando desarman un androide, que aparezcan cables y que las piezas
    desarmadas se vean mejor que son parte del androide desarmado". Antes, el dibujo se deshacía en papelitos de 3 × 3
    píxeles. Ahora se toman los píxeles del sprite que se ven, con sus colores; la fila 0 del dibujo está en Y − 50 (como
    en `cornerOf`). Se parte por sus filas en tres partes que conservan su dibujo (`PARTS`):
    - la cabeza con la antena (filas 0-6);
    - el cuerpo con el cuello, los hombros y la panza (7-17), con las luces apagadas (más oscuras);
    - la pata con el pie (18-20).
    
    Cada parte cae a su manera:
    - la cabeza salta para el lado de afuera, lejos del que lo desarma, dando vueltas, y queda dada vuelta (60 %) o de
      costado;
    - el cuerpo, sin la pata, baja y queda inclinado (las filas de arriba se corren hasta 3 píxeles);
    - la pata sale para el otro lado.
    
    Rebotan hasta dos veces y quedan en el piso del robot, sin salirse de su plataforma.
    
    Del cuello del cuerpo a la cabeza van tres cables de colores (`CABLES`). Son rojo, amarillo y azul, o el primero de
    cada lista que no sea del fondo ni del robot, y miden 10, 18 y 28 píxeles. Se dibujan como curvas que cuelgan con el
    largo que les sobra (Bézier cuadráticas que no atraviesan el piso). Si se estiran de más se cortan con chispas: de
    cada lado cuelga un pedazo con la punta pelada, que chisporrotea un rato y después cada tanto.
    
    Saltan los 4 tornillos (`SCREWS`); los que saltaron mientras lo desarmaban quedan con los pedazos. A los 90 cuadros
    (o antes, si todo quedó quieto) se guarda como quedó: los cables abajo y las partes encima.
  - **El golpe de Centinela (`STRIKE` en `src/game/android-art.js`):** antes era un manotazo que terminaba con el brazo
    estirado a la altura del hombro (la pose de señalar) justo en el cuadro en que el robot se deshacía en papelitos:
    parecía que lo señalaba con la mano y el robot desaparecía. Ahora es un golpe con todo el cuerpo, de 37 cuadros.
    Centinela se queda en su lugar y se mueve el dibujo. Las fases:
    - **apunta (10 cuadros):** se echa para atrás (por lo menos 2 píxeles) y 3 para arriba, con la pinza levantada, el
      visor entrecerrado y el ojo en el robot;
    - **embestida (3):** se tira hacia el robot (30 %, 75 % y 100 % del camino) con una nubecita atrás. En el último
      cuadro la pinza llega justo al cuello: es el golpe, y ahí se desarma;
    - **impacto (4):** se pasa uno o dos píxeles y vibra;
    - **tirón (10):** vuelve 11 píxeles para atrás con la cabeza en la pinza (`an.clawPos`, `an.strikeInfo`). Los
      cables se estiran y el corto se corta;
    - **asienta (10):** suelta la cabeza, que cae dando vueltas, y vuelve a su lugar con los brazos que bajan.
    
    Contra Nabla es el mismo golpe.
  - **El zumbido (V: `$8EE3`, `$9244`, `$9220`):** con robots, el bucle de `$8EE3` (`LDX $54 / BMI $8EE2`) llama
    cada cuadro a `$9207` y a `$9244`, el zumbido: la voz 1 en pulso con la compuerta abierta (`$D404` = `$41`); el
    disparo (`$9220`) usa la voz 2 (`$D40B` = `$11`). Sin robots desde el principio la sala arranca en silencio (`$95E8`
    apaga las voces al cambiar de sala), pero al sacar el último con `$54` = `$FF` el juego vuelve en `$8EE5` sin pasar
    más por ahí y la voz 1 quedaba sonando para siempre (el "ruido trabado"). Al sacar el último se cierra la compuerta
    de las voces 1 y 2 (bit 0 de `$D404` y `$D40B`) y se apagan solas con su release; con robots, el zumbido sigue.
  - **Contra Nabla:** los que caminan se plantan (si está a 200 píxeles o menos), toman envión (14 cuadros) y le tiran
    una tuerca que gira en el aire, en arco, adonde va a estar el ojo (cada uno, una cada 220 cuadros); Pico lo
    picotea desde arriba (30 cuadros) y el golpe de Centinela vale por dos. Cada golpe saca chispas, un "*" y un
    ruido metálico (`tuercazo`): Nabla queda aturdido 120 cuadros (`STUN`: se hunde un poco, no se mueve, no dispara ni
    reprograma), corta el disparo o la caza y dice "Traición. Anotado."; cuando se le pasa, le apunta al que le tiró
    (si es de la banda). Con 3 golpes (`HITS`) se apaga ("Apagando... Volveré.") durante 900 cuadros (`KNOCK`), con
    estrellitas; aunque termine la siesta, sigue apagado hasta que se le pasa.
  - **Defender al agente:** si Nabla le apunta al agente (en los primeros 30 cuadros del aviso), el rebelde que esté
    más cerca y pueda tirar (Pico no tira) le tira una tuerca rápida (14 cuadros) y le corta el disparo.
- **Lo que dicen:** 100 frases nuevas (`{quien}_libre`, `{quien}_va_desarmar`, `{quien}_desarma`, `{quien}_ataca_nabla`
  de los nueve, `{quien}_desvelado`, las de las tarjetas y las de Nabla), con la voz de cada uno. Centinela solo en la
  sala (sin Tuerca, Nabla ni la banda) las dice con sus propias reacciones (`an.react`): la cola de la banda
  (`cast.pending`) no corre sin nadie más y antes esas frases se perdían. Liberado, ya no les ordena a los robots que
  disparen o atrapen al agente ni lo amenaza al irse. Sonidos nuevos de ZzFX:
  `destornillador`, `desarme`, `tuercazo` y `liberado`.
- **Ganchos:** `$38D2` (partida nueva: se reinicia todo), `$98FA` (el cartel), `$A6BD` (los robots de la sala),
  `$724C` y los bucles de revisar y del ascensor (cada cuadro), `$9D09` (la terminal sin comandos).

### Las tres llaves y la puerta de Elvin (modificación) — `src/game/keys.js`

Pedido del usuario: tres llaves de tres colores y una puerta en algún lado que, abierta, termina el juego. Nada de esto
es del original; los dibujos son propios.

- **Dónde:** una llave roja, una verde y una azul, en un mueble vacío de tres salas distintas (al azar con la semilla
  de la partida; el mueble se elige la primera vez que se entra a la sala, como las tarjetas, y nunca en una sala que
  tenga una tarjeta de liberar). La puerta, en otra sala, nunca en los dos pisos de abajo: parada en un piso, con cinco
  filas libres arriba, sin muebles al lado, lejos de los ascensores y en una plataforma que tenga muebles (se llega).
- **El cartel:** el mismo camino que las tarjetas. El gancho de `$98FA` (el salto al cartel de "Nothing here.") copia
  los 144 bytes de la llave (18 caracteres) a `$5000` y sigue en `$9956`, que los invierte (`JSR $9B83`), los dibuja y
  espera a que se suelte el joystick sin sumar al contador de claves. La esquina del cartel en la pantalla está en
  `$10`/`$11` (una dirección de `$4000` en adelante): el dibujo empieza una fila y una columna más adentro, y ahí se
  pinta lo de adentro de la llave del color de la llave, sobre la imagen terminada. Al soltar el joystick, `$99CD`
  borra el cartel; si el agente muere mientras tanto, `$99BB`. Antes de instalar se verifican los bytes de `$98F1`,
  `$9956`, `$99B4`, `$99CD` y `$AAD9`.
- **La puerta:** frente a ella, ARRIBA (el bucle de la sala, `$724C`, mira el flanco del joystick) mete las llaves de a
  una cada 22 cuadros (clic: el ojo de la cerradura se pone blanco). Sin las tres, la lamparita titila y arriba de la
  puerta sale cuáles faltan. Con las tres: `$47` = `$40` (los robots, quietos), tregua de Nabla, las hojas se corren y,
  cuando se terminó de hablar, lo mismo que al salir de la sala (los ganchos de `$A248`) y el final de la salida de la
  torre: la pila en `$FF` y `JMP $AAD9` (escena final y "MISIÓN CUMPLIDA").
- **Arriba a la derecha:** tres llavecitas de 11 × 5 (vacías las que faltan, llenas las que tiene o ya puso).
- **La terminal de comandos:** `LLAVES` (cuáles tiene, cuáles faltan y en qué piso está la puerta); `ESTADO` las suma.
- **Lo que dicen:** Tuerca, al verla, se entusiasma y da pistas (el mueble de la sala que tiene una llave, con la frase
  del mueble y el color; si no hay, para qué lado queda la más cercana: `tuerca_dir_llave_<arriba|abajo|piso>_<izq|der|aca>`;
  con las tres, la puerta: `tuerca_dir_puerta_...`). Centinela se enoja, Nabla lo registra y la banda lo comenta.
- **Ganchos:** `$38D2` (partida nueva: sin llaves, otra puerta), `$98FA`, `$99CD`, `$99BB`, `$724C` y los bucles de
  revisar (`$98A6`, `$99B7`) y del ascensor (`$AD26`, `$AD53`, `$ADBA`, `$ADEA`), `$A248`, `$9D09` (la terminal) y
  `$3AC6` (la computadora de bolsillo): 14 puntos.
- **El truco** (opción `keysCheat`, apagada de entrada como los demás trucos; pedido del usuario: "un truco que todas
  las llaves las tiene el agente juntadas y muestra todo el mapa completo y señala donde está la puerta"): la primera
  vez que corre el pasillo (`$3A15`) o el ascensor (`$3A91`, `$3AB1`) se elige la puerta, el agente recibe las tres
  llaves y no queda ninguna escondida; lo revelado del mapa (`$FF30`, y la copia de toda la torre) se llena entero.
  Con la tecla del mapa (`M`, el botón "Mapa" o Select del gamepad; empieza oculto) se dibuja sobre la imagen el mapa de los 16 pisos (el dibujo `$FC00` de toda la torre,
  cada piso con las filas 1, 2, 4, 5 y 6 de sus caracteres: las otras repiten), del lado contrario al agente (en el pasillo, el sprite 2; en la sala, el agente),
  con la sala de la puerta pintada y titilando, el agente (el sprite 6 del mapa, sobre su ascensor) y abajo qué es cada
  cosa.

### La charla con los personajes (modificación) — `src/game/talk.js`

Pedido del usuario: duplicar los diálogos de los robots y hacerlos más interactivos. Las frases se duplicaron (cada
categoría tiene el doble, agregadas al final en el mismo orden: el código que elegía una frase por su número ahora elige
entre las equivalentes, `lineLike` en `src/game/cast.js`), y el agente ahora también habla:

- **Con quién:** el más cerca de los que están a tiro (`REACH`: a los que vuelan, más lejos; a los de la barra, a la
  distancia de la que huyen), despierto, sin lastimar y sin estar en otra cosa (buchoneando, llamando desde una
  terminal). No en una escena, con la terminal abierta, con la puerta abriéndose ni con el agente saltando o cayendo.
  Arriba del elegido, un globito con puntos que se van agregando.
- **El menú:** la tecla de hablar (`H`, los botones de los hombros del gamepad o el botón "Hablar") abre una caja azul
  de borde celeste como la pantalla del C64 (la opción elegida, en video inverso), ubicada donde tape lo menos posible
  al agente y al que habla. Hasta ocho temas (`MAX_OPTIONS`: primero lo recién destapado, como la noche del rayo; después
  lo que todavía no se usó) y "Chau". El juego se para mientras
  tanto (`src/main.js` dibuja el menú sobre una copia de la imagen).
- **El turno:** el agente dice lo suyo sólo en el subtítulo ("AGENTE: ...", sin voz), el otro contesta con su voz y su
  nombre en el subtítulo, y el menú vuelve. Termina si el agente se despide, se mueve más de 12 píxeles o se va de piso,
  si el otro se aleja o se va, o al salir de la sala (`$A248`). Mientras se charla (o hay una pregunta en el aire), nadie
  más empieza a hablar (`an.talkHold`).
- **Consecuencias:** la lealtad a la familia (`src/game/gang.js`) baja con el buen trato; Tuerca da pistas de las llaves
  y de la puerta (si un jefe lo ve, a veces queda mal); a Centinela le cambia el humor (`an.feel`: halago, provocación,
  amenaza, rendición) y, contento, a veces se le escapa para qué lado está la puerta; Nabla acepta una tregua
  (`cast.truceUntil`) o se enoja y ataca; Pico y Chaveta prometen no avisar o no buchonear (`crew.mem.quietUntil`,
  `crew.mem.promiseUntil`: `src/game/crew.js` lo respeta y dicen `pico_promesa` o `chaveta_promesa`). Delante de un
  jefe, el que ya no es leal no puede charlar (`<quien>_t_vigilado`) y a veces queda mal.
- **Las preguntas:** cada tanto (la primera a los 700 cuadros de entrar, después cada 1700 a 2600), uno de los que están
  cerca le pregunta algo al agente; arriba aparece "H: CONTESTAR" y hay 320 cuadros para contestar (sin respuesta:
  `<quien>_qr_<pregunta>_nada`). Nabla toma examen: seis cuentas, con la buena y dos malas mezcladas.
- **Las frases:** `<quien>_t_<tema>` (las respuestas), `<quien>_q_<pregunta>` y `<quien>_qr_<pregunta>_<respuesta>`
  en `tools/android/lines.json`: 171 categorías, todas con voz.
- **Ganchos:** `$38D2` (partida nueva: se olvida todo), `$724C` (cada cuadro de la sala) y `$A248` (al salir).

#### Segunda ronda: cómo salir, dónde está cada cosa, Centinela liberado, la iniciativa y la historia

Pedido del usuario: duplicar otra vez los diálogos; poder preguntarles cómo salir y dónde están las cosas (sólo si
están del lado del agente); que Centinela liberado ayude en vez de atacar; que se acerquen al agente a hablarle o vayan
a un mueble a mostrárselo; preguntarles por qué están ahí, y armar un guion de cada uno.

- **Las frases:** `tools/android/lines.json` pasó de 3482 a 7940 frases (1124 categorías), de 104 a 230 diálogos, de 98
  a 208 escenas, de 62 a 144 plantillas y de 112 a 276 plantillas de muebles; con la voz, 8360 frases (273 MB).
- **"¿Cómo salgo de acá?" y "¿Dónde está...?"** (`HELPERS`: Tuerca, Pico, Chaveta, la barra y Centinela). Se pueden
  preguntar siempre. El que todavía es leal a la familia (lealtad ≥ 0,6) se niega (`<quien>_t_salir_no`), el que duda
  contesta vago (`_duda`) y el que ya no es leal (< 0,3) o está liberado ayuda: con las tres llaves, a la puerta de
  Elvin; con la salida abierta, para qué lado; si no, la regla (tarjetas o piezas), cuánto falta (`salir_falta_mucho`,
  `_mitad`, `_casi`) y que también están las llaves. "¿Dónde está...?" abre un segundo menú (`DONDE`: llave, puerta,
  pieza, clave, tarjeta, terminal, Elvin; sólo lo que tiene sentido en la partida, y "Nada, olvidate", que vuelve):
  dice lo más cercano y para qué lado queda (`<quien>_dir_<lado>`), y si está en la sala va a señalarlo. Nabla nunca
  ayuda (`nabla_t_salir`); Centinela sin liberar se burla (`centinela_t_salir`).
- **Centinela liberado:** `an.freeCat` cambia cada categoría por su `libre_<cat>` (lo cuida, lo felicita, le pide
  perdón por lo de antes) y calla lo que es de vigilante sin versión de liberado (órdenes, amenazas, trampas, burlas:
  `FREE_SKIP`); escenas `libre_tuerca`, `libre_nabla` y `libre_trio`, y ninguna escena de jefe. En la charla, en vez de
  "Rendite" y "Me rindo": "¿Me ayudás con los robots?", "Gracias por cuidarme", "¿Te acordás cuando me vigilabas?",
  "¿Y ahora qué vas a hacer?", y su pregunta pasa a ser "¿Vamos juntos?" (`centinela_q_juntos`).
- **La iniciativa:** cada tanto (`INIT`: la primera a los 900 cuadros de entrar, después cada 1500 a 2400) uno de los
  que se mueven (`MOVERS`: todos menos Nabla, que no se le acerca a nadie; Tuerca, sólo después de presentarse) se
  acerca al agente para hacerle su pregunta o, si es aliado, pasarle un dato (`<quien>_acerca_dato`: la llave más
  cercana, la puerta, una pieza, una tarjeta o una clave), o va a un mueble, lo llama ("¡Vení a ver esto!",
  `<quien>_muestra`, con un "!" arriba de la cabeza) y dice algo de ese mueble (plantillas `muestra` con su nombre). El
  aliado agrega si tiene algo adentro (`muestra_algo` / `muestra_vacio`); Centinela y Tuerca, de qué color es y para
  qué sirve. Espera un rato a que el agente le conteste y vuelve a lo suyo. Pico vuela; Centinela va por el aire
  (`an.goNear`, como cuando sale a buscar al agente, pero sin el golpe).
- **La historia:** "¿Por qué estás acá?" cuenta cada vez un poco más (`<quien>_historia_1` a `_3`, y `_fin`: no saben
  más), "¿Qué sabés de Elvin?" (`<quien>_t_elvin`), y cuando alguien nombra la noche del rayo (el segundo pedazo de
  cualquiera) aparece "¿Qué pasó la noche del rayo?" con todos (`<quien>_t_rayo`). Con cuatro versiones juntadas
  (`SECRET_AFTER`), a Nabla se le puede decir "Ya sé lo de la noche del rayo." y suelta su secreto, una vez y en tres
  partes (`nabla_t_secreto_1` a `_3`). Si Nabla se pone a reprogramar en el medio, termina de hablar igual.

#### El guion: la noche del rayo

Nadie vio nunca a Elvin en persona: sólo se oye su voz por los parlantes, y su sala está arriba de todo. Ninguno sabe
bien para qué los quiere; cada uno tiene su teoría. Lo que cuenta cada uno:

- **La noche del rayo.** Un rayo pegó en la antena de la torre. Esa misma noche reventó la caldera del sótano.
- **Centinela** era una cámara de vigilancia con brazos. Con el rayo hizo cortocircuito y empezó a pensar (desde
  entonces, la cinta azul). Vigila porque es lo que siempre hizo; le mandaba informes a Elvin y nunca lo vio. Liberado,
  cuida al agente, le da vergüenza lo que hizo antes y le sigue diciendo "señor Nabla" a Nabla, por costumbre.
- **Nabla** fue lo primero que hizo Elvin: estaba desde antes del rayo, sabe todo y no dice nada (frases de cinco
  palabras como mucho). Su secreto: el rayo no fue casualidad. Elvin abrió la antena a propósito para llamarlo, porque
  quería robots que pensaran. Funcionó.
- **Tuerca** lo armaron al día siguiente con los repuestos tirados: las piernas eran de una tostadora (por eso salta) y
  la tuerca amarilla del pecho era de la caldera (Elvin le dijo que no se la saque nunca). No conoce otro lugar.
- **Pico** es el loro mecánico de Elvin. Esa noche se le abrió la jaula y se escapó; repite lo que oyó ("¡Funciona!",
  "¡Bum!").
- **Chaveta y la barra** (Bulón, Clavija, Remache, Tornillo y Perno) salieron de las chispas de la caldera. Chaveta y
  Bulón se pelean por quién salió primero; Clavija salió "ya peinada", Remache "ya enojado", Tornillo girando y Perno
  asustado.

### Salas nuevas — `tools/rooms/`

`generate.mjs` las diseña con las piezas de las originales (pisos en las filas 6, 12, 18 y 24, plataformas intermedias,
plataformas móviles simples y apiladas, muebles, terminal, robots y a veces el orbe) en 7 estilos (pisos y ascensores,
torre central, ascensores dobles, escalera, islas, fosas, pasarelas) y colores tomados de las originales. Se reparten
las clases como en la torre (7 + 7 de dos puertas iguales, 6 + 6 cruzadas, 6 + 6 + 6 + 6 de una puerta).

Cada sala se acepta sólo si `model.mjs` comprueba con un modelo conservador del agente (caídas "limpias", saltos sobre
5 caracteres firmes, plataformas móviles de a una parada) que desde cada puerta se llega a la otra y a todos los muebles.
Se toleran encierros (lugares desde donde no se vuelve a una puerta) en hasta el 12 % de los estados, como en el
original: se sale con RUN/STOP (`Esc`), que repone las plataformas de la sala, o con un reinicio en la terminal. Con el
mismo modelo pasan 10 de las 32 originales (las otras usan saltos y caídas precisas que el modelo no da por seguras).

`render.mjs` las hace dibujar por el juego emulado (hojas de contacto en `tests/browser/salas/`) y comprueba que al
entrar por cada puerta el agente quede parado. Las 50 pasan. Datos: `src/data/new-rooms.json` (semilla 1984).
