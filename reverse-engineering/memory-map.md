# Mapa de memoria (primera pasada)

Juego en marcha, después de la reubicación del crack y de la inicialización (`$38D2-$39D5`). `$01 = $25`: RAM en todo el
espacio salvo E/S en `$D000-$DFFF`; de las ROMs el juego sólo usa 36 glifos de la de caracteres, que copia en cada
inicialización (`entry-point.md`). Confianza: V verificado, P parcial, I inferido. Falta el inventario completo con
cobertura (ver `unknowns.md`).

| Rango | Contenido | Evidencia | Conf. |
|---|---|---|---|
| `$0000-$00FF` | Página cero. Reloj `$D1-$D4` (cuadros, segundos, minutos, horas BCD), pausa del reloj `$D5`, muerte `$43`, caída `$41`, posición `$2D`, cuadro de animación `$3F`, cambio de hora `$C1`, generador de azar `$EB/$EC` (no lo limpia la inicialización), robots quietos `$47` (se mueven con `$FF`), esfera `$6D` (bit 7: la sala no tiene), opción del menú de la terminal `$8A`. Computadora de bolsillo: ventana elegida `$8F`, origen de la pieza que se arrastra `$90`, ventanas ocupadas `$92-$97` y sus colores `$98-$9D`, guante `$9F` (0 arrastra, 1 libre, 2 teléfono), pieza de arriba de la ventana de memoria `$C3`, rompecabezas resueltos `$C8-$D0` y cuántos `$D8` | `routines.md` | V |
| `$0340-$03FF` | Rutina del arreglo PAL/NTSC del crack (copiada en `$4228`) | desensamblado | P |
| `$0880-$0CFF` | Motor de voz de Electronic Speech Systems (copiado de `$C080` por el crack) | `routines.md` | V |
| `$0400-$07FF` | Pantalla del KERNAL, sin uso en el juego salvo la terminal de seguridad, que guarda ahí la memoria de color mientras está abierta (`$9D3A`, `$9E7C`; ver `routines.md`). La torre ampliada guarda ahí la sala nueva que se juega (`$0400`) y la copia de sus plataformas (`$0600`): mientras una terminal está abierta, la copia de colores queda aparte y la sala en su lugar | cobertura, `$9D09` | V |
| `$0E70-$0EAF` | Punteros a las 32 salas | `$A3D4` | V |
| `$0EB0-$1D63` | Datos de las 32 salas (formato en `rooms.md`). La primera pasada creía que `$1000-$16FF` eran restos de la intro: son salas | `$A39C`, `src/game/room-format.js` | V |
| `$1D64-$1FD9` | Copias de respaldo de las plataformas móviles; tablas `$1FDA` y `$2016` (29 + `$FFFF`) | `$B03B`, `$A12E` | V |
| `$20D6-$2111` | Punteros a las listas de robots; `$2112-$2211` los programas de los robots (bytes de comandos); `$2212-$2231` los 32 comienzos de programa que sortea `$B07E` | `$B07E`, `$8F02` | V |
| `$232C-$23B2` | Tabla de muebles (5 bytes por tipo) y sus dibujos a continuación | `$A520` | V |
| `$30F3-$31F2` | 128 punteros al contenido de los muebles revisables (los reparte `$B263`) | `$B263` | V |
| `$208E-$20D5` | Las 8 contraseñas de 9 letras (codificación A) | `texts.md` | V |
| `$3431-$3470` | Fila del panel de la computadora de bolsillo (siestas, reinicios, clave, reloj) | `$801A` | V |
| `$3855-$38D1` | Cargador de récords del crack; `$38D2-$3A7F` inicialización del juego | `entry-point.md` | V |
| `$4000-$43E7` | Pantalla de texto principal (banco 1 del VIC-II) | VIC-II | V |
| `$4400-$44FF` | Datos de sprite de la computadora de bolsillo y del ascensor (punteros `$10`-`$13`). El androide de la banda azul toma prestados `$4400-$447F` (punteros `$10` y `$11`: dibuja cada cuadro en uno mientras se ve el otro) mientras el agente está en una sala donde está él | `$3EBA`, `$3EE7`, `$AFEF`, `$B025`, `$3D3C`, `$3D41` | V |
| `$4800-$4FFF` | Juego de caracteres B (salas, terminal, final); letras desde `$4B88`, dígitos desde `$4C58` | `$39B7`, `$39CC` | V |
| `$4D80-$4DBF` | Datos del sprite 5: marcas rojas de la ventana de memoria o la pieza que se arrastra | `$3F16`, `$3FA9` | V |
| `$4EF5-$4F24` | Lista de piezas encontradas (bit 6 = marca roja, `$FF` = fin); `$4F25-$4F54` sus colores; `$4FB5-$4FBD` letras de la clave | `routines.md`, "Piezas" | V |
| `$5000-$508F` | Dibujo de una pieza a partir de su ficha | `$9C3A` | V |
| `$5800-$5FFF` | Juego de caracteres A (computadora de bolsillo); letras desde `$5B30`, dígitos desde `$5C00`; `$5C50-$5FAF` (códigos `$8A-$F5`) son las seis ventanas de piezas (`$90` bytes cada una; 0 y 3 = ventana de memoria) con la computadora encendida, y el mapa con la computadora apagada | `$39B4`, `$39C9`, `$B63B`, `$3E5C` | V |
| `$7C44-$7D4B` | Diálogo del teléfono (filas de 22) | `$7BE9`, `$7FFE` | V |
| `$7BC2-$8017` | Teléfono: menú, elección (`$7D8C`), acciones "CORRECT ORIENTATIONS" (`$7F80`) y "HAVE WE ENOUGH" (`$7FCA`) | `routines.md` | V |
| `$81FB-$82AA` | Mensajes de la computadora de bolsillo (filas de 22) | `$81D7` | V |
| `$8398-$83E9` | Reloj | `routines.md` | V |
| `$94FA-$95D9` | Colisión con robots, rayos y orbes; muerte `$95C0` | `routines.md` | V |
| `$9FF0-$A0D0` | Terminal de seguridad: tabla de filas y textos (24) | `$A001` | V |
| `$A21C-$A241` | Mensajes de clave (19) | `$A1DC` | V |
| `$B89A-$B988` | Textos y tablas del resumen final y del récord | `$B844`, `$BC42` | V |
| `$BD8F-$BDD6` | Textos de fin de partida (36) | `$BCEA` | V |
| `$BDFB-$BE58` | Grabador de récords del crack (desactivado con `RTS` en `$BD60` al elegir trucos) | desensamblado | V |
| `$BF51-$BF9F` | Función de voz del juego | `routines.md` | V |
| `$BFC0-$C04F` | Fichas de las 36 piezas (4 bytes: rompecabezas, cortes, cortes, banderas; bits 2-3 = volteos) | `$B1A7`, `$7F80` | V |
| `$C080-$C4FF` | Copia original del motor de voz (fuente de la reubicación) | `$41E0` | V |
| `$C220-$C2CF` | Pantalla guardada bajo el menú del teléfono | `$7BE6`, `$7E14` | V |
| `$C500-$C5FF` | Tabla espejo para voltear una pieza de izquierda a derecha | `$7999` | P |
| `$C690-$C9EF` | Las seis ventanas de piezas guardadas mientras la computadora está apagada | `$B63B`, `$3E5C` | V |
| `$C9F0-$CEFF` | Las 9 tarjetas resueltas (`$90` bytes), con las que se compara una ventana | `$80B6` | V |
| `$CF00-$CF7F` | Tabla de récords (la carga el crack de `I.MISSION HI/REM`); `$CF80-$CFEA` copia de `$90-$FA` | `$3855`, `$38C8` | V |
| `$B593-$B632` | Máscaras para dibujar salas y ascensores en el mapa (por clase de sala) | `$B436`, `$B52E` | V |
| `$FC00-$FF2F` | Dibujo del mapa (17 × 6 caracteres; el ascensor lo lee para saber hasta dónde llega) | `$B50C`, `$787A` | V |
| `$FF30-$FF95` | Mapa revelado (`$FC` = oculto) | `$B757` | V |
| `$FF96-$FFCB` | Mapa: 9 columnas × 6 pisos, número de sala o `$FF` | `$B47E`, `$8B96` | V |
| `$FFCC-$FFEB` | Permutaciones de salas (4 grupos de 8) que arma `$B2B3` en cada partida | `routines.md` | V |
| `$FFFA-$FFFF` | Vectores en RAM; `$FFFA` (NMI) = `$38D2` (RESTORE: partida nueva), lo cambia el motor de voz en cada tramo | `$0899`… | V |
