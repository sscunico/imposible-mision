# Incógnitas, pendientes y diferencias conocidas

## Pendiente

1. **Desensamblado completo y clasificado** de los 64 KB con cobertura de varias partidas (como en Android II).
   Hoy hay un desensamblador por rango (`tools/dis.mjs`) y el análisis puntual de las rutinas de `routines.md`.
2. **Carteles "Searching" y "Nothing here"** de la búsqueda en los muebles: no son texto en ninguna de las dos
   codificaciones; probablemente sean gráficos de sprite. Para traducirlos hay que ubicarlos y redibujarlos.
3. **Frases de voz 0, 4 y 6**: no identificadas (0,28 s, 3,30 s y 0,22 s). No hay reconocimiento de voz instalado
   para confirmarlas; se identificaron por contexto y por la envolvente las frases 1, 2, 3, 5 (risa) y 7 (grito).
4. **Trucos del crack no verificados**: siestas y reinicios infinitos (`$A1CE`), búsqueda rápida (`$98B3`), tecla Q
   para ver el final (`$71C6`).
5. **Pantallas de la computadora de bolsillo con texto** (diálogo del teléfono, mensajes): la traducción se verificó
   en memoria (los bytes originales coinciden y cada fila conserva su ancho) y en el panel (siestas/reinicios); falta
   capturar en pantalla el teléfono y los mensajes, que requieren manejar el guante.
6. Archivos del disco sin analizar: `IMP.MISSION CRZY` (variante) e `IMP.MISSION CPIC` (dibujo).
7. Torre ampliada: las 50 salas nuevas están validadas con un modelo conservador del agente (`tools/rooms/model.mjs`) y
   el juego las dibuja y deja al agente parado en cada puerta, pero no se jugaron enteras a mano. El modelo no conoce a
   los robots (con la modificación "los robots no matan" no importan) y aproxima el salto y la caída con medidas del
   emulador. Falta jugar una partida completa de la torre de punta a punta.
8. El androide de la banda azul se probó en salas puestas al lado del arranque (emulador y página real): aparece en la
   esquina, se acerca, se aparta, comenta saltos, caídas, quietud, caminata y salidas, recuerda lo que pasa, se presenta
   con una escena, mueve los brazos según el humor y cambia el tono de la voz. No se jugó una partida entera con él; el
   comportamiento fino (cuánto habla, a qué distancia queda, cuánto cambia el tono) puede pedir ajustes.
9. La IA de la terminal se probó con una API de Anthropic simulada (pruebas y Chrome): el pedido (modelo, formato fijo,
   esfuerzo bajo, respaldo, historial que sólo crece), los errores y el camino página → servidor → SDK. No se probó
   contra la API de verdad porque en esta PC no hay una clave configurada; las respuestas reales pueden pedir ajustar el
   texto de instrucciones (`SYSTEM` en `tools/terminal-ai.mjs`).

## Diferencias conocidas del emulador propio

1. **Momento de los accesos de E/S dentro de la instrucción** (igual que en Android II): se hacen al comienzo de la
   instrucción y no en su ciclo. Efecto medido: entre `$38D2` y `$39D6` la cantidad de interrupciones no coincide
   con VICE y difieren zonas de pantalla en construcción (`entry-point.md`). Como el juego usa temporizadores para
   el azar, la disposición de salas y robots de cada partida puede no ser la misma que en un C64 real.
2. **Robo de ciclos del VIC-II por instrucción completa** y dibujo por línea (no a mitad de línea).
3. **SID**: modelo aproximado (filtro simplificado, formas combinadas como AND). Las continuas del 6581 (escalón al
   cambiar el volumen, que hace audible la voz) siguen los valores de reSID 0.16.

## Decisiones tomadas

- La versión web arranca en `$38D2` (con una llegada al azar, para que el mapa cambie como en el original) y no
  reproduce la intro, el título ni el menú del crack (necesitan las ROMs del
  C64, que no se distribuyen). Se eligió "sin trucos" y "conservar los récords del disco" (`L`): con `R` el crack
  escribe en el disco.
- La grabación de récords del crack queda desactivada (la desactiva el propio crack al elegir trucos): el juego no
  vuelve a tocar el disco. Los récords duran lo que dura la sesión.
- La traducción no cambia anchos ni código; las letras con tilde van sólo en el juego de caracteres B, en códigos
  vacíos que el juego nunca escribe ni muestra (medido). El juego A no tiene lugar, así que sus textos se
  redactaron sin tildes ni "¿".
- Mapa al azar: se reproduce el origen real del azar (el momento de llegada a la inicialización) en lugar de
  sembrar el generador con un número cualquiera; así cada mapa posible es uno que el original también puede armar.
- Botón "Orientar piezas": no reimplementa la lógica ni cambia código del juego. Aplica a toda la lista de piezas
  lo que la opción "CORRECT ORIENTATIONS" del teléfono (`$7F80`) hace con las dos piezas a la vista. Usa las rutinas
  del juego (`$9C7D`, `$3F16`) sólo en la vuelta de sus bucles (`$3AF5` con el guante libre, `$3A15`), así nunca
  interrumpe una rutina a medias. Desde una sala espera a volver al pasillo, porque desde ahí no se ven las piezas.
  No cuesta tiempo ni toca los colores ni las copias de las ventanas de trabajo. Deja la marca roja del teléfono, la
  señal del propio juego de que una pieza ya está bien orientada.
- Torre ampliada (`rooms.md`): "juntar todas las tarjetas" se interpretó como armar las 9 tarjetas del rompecabezas (en
  el juego, las tarjetas resueltas de `$C9F0` con las que se forma la clave); como opción, encontrar las 36 piezas. La
  puerta aparece en el piso de arriba de todo y se empieza abajo, así el recorrido es subir la torre. La terminal de Elvin
  original sigue funcionando (es otro final posible con la clave completa). Se toleran encierros chicos en las salas
  nuevas, como en las originales, porque RUN/STOP repone las plataformas de la sala.
- Androide (`rooms.md`): se pidió "lo más parecido a los robots del juego"; el dibujo es propio (no se copió ni se
  exportó el gráfico de Epyx), del mismo tamaño y con los mismos colores de sala que los robots, y se mueve con el
  patrón medido de los robots más sus propias reglas. No hay memoria libre visible para el VIC-II, así que cada cuadro
  (armado en el momento con la cabeza, el cuerpo, los brazos y la llama) se escribe en uno de dos bloques prestados de
  la computadora de bolsillo y del ascensor mientras el agente está en su sala. Para que el juego no lo vea chocar se
  usa una máscara del VIC-II emulado (sprites que se dibujan sin registrar colisiones), y el subtítulo se dibuja sobre
  la imagen en el borde: son las dos únicas cosas que no hace el propio C64. Está en las salas con hasta 3 robots (64
  de 82). "Vos sos el robot" se interpretó como que las frases las dice él, en primera persona, con una personalidad
  propia (Centinela, la unidad de vigilancia de Elvin). Su voz son 1582 s de muestras a 8 kHz (8,5 MB de datos en la
  página; con más escenas convendría bajar a 7 kHz). El tono por humor se calcula al hablar (no se graban seis
  versiones de cada frase); el cambio de tono corre también los formantes (suena a una máquina más chica o más grande,
  no a la misma voz cantando más agudo). El ánimo se pidió con "variables de peso": son tres (ira, miedo, alegría) con
  efectos y tiempos elegidos a mano; no se ajustaron jugando partidas completas.
- Terminal estilo Commodore 64 (`routines.md`, "Terminal de seguridad"): la pantalla se dibuja sobre la imagen (como el
  subtítulo) porque la terminal del juego está en modo texto multicolor, donde el celeste no puede ser color de letra.
  Los comandos no reimplementan las acciones: eligen la opción del menú y aprietan fuego, y el juego decide. "Comodore
  65" se tomó como el Commodore 64 que menciona el mismo pedido (colores azul y celeste). Mientras está abierta, el
  joystick del jugador no llega al menú (sí RESTORE).
- "Los robots no se duermen al poner siesta": medido en el emulador, la siesta del juego funciona (los robots y la
  esfera quedan quietos unos 15 segundos, lo que dura en el original). Lo más probable es que no hubiera claves (el
  juego responde "SE REQUIERE CLAVE") o que no se notara. Se agregó la opción "terminales sin clave", prendida por
  defecto como las otras ayudas, las "Z" sobre los robots dormidos y que Centinela también se duerma.
- "Que diga conectado a ELVIN": ELVIN es el nombre de la IA (la computadora central de la fortaleza); el encabezado de
  la terminal, las opciones y el encabezado de la página muestran el estado de la conexión. Lo que no es un comando
  siempre va a ELVIN; sin conexión, ELVIN explica qué falta (en lugar del error de sintaxis).
- IA de la terminal: opcional, sólo con el servidor local; la clave queda en la PC (en `.env`, fuera de git). Se eligió una llamada por mensaje
  a la Messages API con salida estructurada (texto + acción) y no un agente alojado (Managed Agents): la terminal
  necesita respuestas rápidas y las acciones ocurren en la página. Modelo: Claude Opus 5.5 (se puede cambiar con
  `IM_TERMINAL_MODEL`), esfuerzo bajo, respaldo por rechazo activado. A la API van el texto escrito y el estado de la
  partida; nada de la PC ni del usuario.
- La torre se conecta con el motor en direcciones fijas de su código (`HOOKS` en `src/game/expansion.js`) y verifica esos
  bytes antes de instalarse. No cambia bytes de código: usa ganchos del emulador (`C64.addHook`), que corren justo antes
  de que la CPU ejecute la instrucción de esa dirección.
