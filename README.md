# Impossible Mission (Commodore 64) — ingeniería inversa y versión web

Preservación de *Impossible Mission* (Epyx, 1984, versión C64) a partir del disco
`Impossible Mission (USA).D64`, con evidencia verificable en cada paso. La fuente de verdad es
`original/impossible-mission.d64` (copia exacta; SHA-256 en `original/SHA256SUMS.txt`). El disco es un crack de
Remember (1997) del original NTSC con arreglos para PAL (`reverse-engineering/d64-analysis.md`).

## Versión jugable (web)

**Abrir:** doble clic en `index.html` (funciona sin servidor y sin internet), o `npm start` y entrar a
`http://127.0.0.1:8065/`. Muestra las rayas de carga y, en el medio de la pantalla, el botón de "play" (▶): el juego
empieza cuando lo apretás (o con `Enter`); con `index.html?autostart` arranca enseguida (lo usan las pruebas).
Desde el servidor (`tools/serve-app.mjs`), la página carga `build/app.js` con su versión en la dirección
(`build/app.<versión>.js`, con el SHA-256 de su contenido), que el navegador guarda un año: no lo vuelve a bajar hasta
que cambie. El resto de los archivos se guardan y se revalidan (ETag).

**Compilar:** `npm install` (una vez) y `npm run build`. Genera `build/app.js` con los fuentes de `src/`, la imagen
de arranque y la voz en castellano, y `build/loader.js` (10 KB, lo primero que corre en la página: el tamaño de la
pantalla y las rayas de carga), y copia jQuery 3.7.1 y Bootstrap 5.3.3 a `vendor/`.

**Motor:** esta versión **ejecuta el código máquina original** en el emulador propio (6510 + VIC-II + CIA + SID en
JavaScript). Arranca desde la imagen de la máquina al empezar la inicialización del juego (`$38D2`), derivada del
D64. Desde ese punto el juego no usa las ROMs del C64, salvo los 36 glifos (letras y dígitos) que copia de la ROM de
caracteres, que vienen en la imagen; las ROMs no se distribuyen (`reverse-engineering/entry-point.md`). No es todavía
una transpilación de las rutinas a JavaScript.

**Mapa al azar, como en el original:** cada partida arma otro mapa (salas, robots y puzzles). El juego mezcla su
generador con la línea de barrido del VIC-II, así que en un C64 real el mapa depende del momento en que llega a la
inicialización (de cuándo apretó las teclas el jugador al cargar). La versión web reproduce eso: en cada inicio o
reinicio la inicialización arranca en un momento al azar y el juego arma el mapa con su propio código. RESTORE
también arma uno nuevo, como en el original.

**Controles:** joystick del puerto 2 con las flechas (o el numérico) y fuego con `Ctrl`, `Espacio` o `Num 0`
(configurables), o un gamepad. `Re Pág` = RESTORE (partida nueva), `Esc` = RUN/STOP (en una sala, rendirse),
`Pausa` pausa, `F9` = Orientar piezas.

**Guardar la partida** (no es del original): con la cuenta de Google (botón "Acceder con Google", Google Identity Services, `src/ui/account.js`) se guarda la partida en el navegador (IndexedDB, `src/ui/saves.js`), cinco lugares por cuenta, con el botón **Partidas**. Sólo se guarda en el ascensor o en un pasillo (el bucle `$3A15` y el viaje `$3A91`/`$3AB1`): ahí no hay sala armada y lo de las modificaciones son datos. La partida guardada (`src/game/savegame.js`) es la máquina entera (`src/machine/state.js`), los datos de cada modificación (sin las funciones ni el banco de voces; los generadores al azar con el punto de su secuencia; lo que apunta a otro módulo o a una sala, como referencia) y los bytes de las salas nuevas, más las opciones con que se jugó. Para cargar se arranca una partida nueva con esas opciones, se repone la máquina y se vuelcan los datos en los objetos de esa partida; sigue byte a byte igual que la original (`tests/savegame.test.mjs`). El Client ID de Google lo da el servidor en `/api/config` (`GOOGLE_CLIENT_ID` en el `.env`, ver `.env.example`); con `index.html` abierto desde el disco no hay cuenta. El token de Google se lee en la página (cuenta, nombre y foto) y no se manda a ningún lado.

**Tráfico** (no es del original): la página `trafico.html` la ve sólo el administrador (`TRAFICO_ADMIN` en el `.env`: su correo de Google). Muestra quiénes están ahora (y si juegan), un mapa de dónde están y estuvieron, cuánta gente hubo al mismo tiempo durante un día (minuto a minuto), quiénes entraron con Google y la historia por día. Cada página abierta avisa al servidor cada 30 segundos (`src/ui/presence.js`: un número al azar del navegador, si se juega, celular, idioma y zona horaria). Al entrar con Google, el token va al servidor, que lo verifica con las claves de Google y abre una sesión (una cookie firmada; `tools/trafico/`). La ciudad sale de la IP (ip-api.com; la IP de los que no entraron con Google se guarda y se muestra al administrador) o, si no se puede, de la zona horaria (`tools/trafico/zonas.json`, de la base de la IANA). Se guarda en `~/.imposible-mision/trafico` (`TRAFICO_DIR`), fuera de la carpeta del juego; ver `.env.example`.

**En el celular:** controles táctiles (`src/ui/touch.js`, no son del original): una cruz de 8 direcciones a la
izquierda y el botón de fuego a la derecha, con botones chicos para hablar (H) y el mapa del truco (M) (la pausa está en la barra). Parado, van un 20% del alto más
arriba del borde, para que no los tape la barra del navegador (y hasta un 3 % más, con el teclado de la terminal también, si sobra lugar debajo de los botones del emulador: así no se achica la pantalla). No tapan la imagen: acostado van en los costados
que sobran (la pantalla del C64 es más angosta que la del celular) y parado, abajo; la pantalla se achica lo justo para
dejarles lugar (los botones del emulador, acostado, en dos columnas). Salen solos en pantallas táctiles (`pointer:
coarse`) y se muestran u ocultan con el botón de la barra. Multitáctil (se camina y se dispara a la vez), sin zoom ni
menú al mantener apretado (`touch-action: none`), con los márgenes seguros del celular (`env(safe-area-inset-*)`) y
un golpecito de vibración. Mandan las mismas teclas que el teclado, así funcionan también en el menú de la charla.

**El teclado de la terminal (celular):** al entrar a una terminal, la cruz y el fuego dejan lugar a un teclado propio
abajo, a todo el ancho (`TouchKeyboard`): los números, QWERTY con la Ñ, coma, punto y borrar; abajo `#+=` (los
símbolos del BASIC: `" $ ( ) = + - * / : ; ? !` y más), las flechas para mover el cursor y repetir el comando anterior,
ESPACIO, **PEGAR** (lo que haya en el portapapeles), ENTER y **SALIR** (como Esc: vuelve al juego, también con un
programa corriendo). En la PC se pega con Ctrl+V; lo pegado entra de a un renglón (así se puede pegar un programa BASIC). No es el teclado del
celular, que no siempre sale solo y tapa media pantalla: este se le descuenta a la pantalla, así la terminal queda
entera arriba (acostado, además, se esconden la barra de arriba y los botones del emulador). Al salir vuelven la cruz y
el fuego.

**La página:** arriba, un menú (Bootstrap 5; en el celular se pliega en ☰) con Jugar, Cómo jugar, Opciones,
Controles y Depuración, y una insignia propia al estilo C64 (una computadora de la época dibujada para esta página; no
es el logo de Commodore). La pantalla del juego ocupa todo el espacio que queda y se ajusta sola al tamaño de la
ventana y a la orientación. Muestra el borde del C64 fino (4 píxeles alrededor de la zona de juego, más la franja de
abajo donde salen los subtítulos de Centinela): así el juego se ve entre un 17 y un 28 % más grande que con el cuadro
entero; en Opciones, "Borde del C64: completo" lo muestra como en un televisor. La pantalla sale con ese tamaño
desde el primer cuadro: lo calcula `build/loader.js` (`src/loader.js`), un script chico que corre antes que el resto
(`build/app.js` pesa 62 MB, casi todo las voces de los personajes), con el mismo cálculo que usa después la interfaz (`src/ui/screen.js`).

**Rayas de carga:** al abrir la página, la pantalla muestra sólo las rayas de un C64 que carga un casete
(`src/graphics/c64-loading.js`), como en los cargadores rápidos de la época: un cuarto de segundo de tono piloto (rayas
parejas en azul y celeste que se corren) y tres cuartos de segundo de datos (rayas finas de alto y color al azar, que
cambian 50 veces por segundo); después siguen tranquilas (el tono piloto). El juego no arranca solo: en el medio de la
pantalla está el botón de "play" (un círculo con el triángulo) y empieza al apretarlo; también con `Enter` o el botón
Iniciar. Como el juego empieza con un clic o una tecla, el sonido suena desde el principio (el navegador no deja sonar
antes del primer gesto). Se apagan en Opciones ("Carga con rayas al abrir la página": la pantalla queda negra, con el
botón de "play"); si el sistema pide reducir el
movimiento, cambian despacio (menos de 3 veces por segundo). `node tools/browser-loading.mjs <carpeta>` verifica el
tamaño desde el primer cuadro, que no haya otra cosa que rayas, que el juego no arranque solo, que el botón de "play"
esté en el medio de la pantalla y que al apretarlo arranque (y con Enter), y guarda capturas.

Los botones del juego (iniciar, pausa, reiniciar, RESTORE, orientar piezas, sonido,
volumen, pantalla completa) van en una columna de botones chicos al lado de la pantalla (en una fila abajo, en
pantallas angostas o paradas); cada uno muestra su nombre, qué hace y su tecla en un tooltip de Bootstrap. Opciones y
Depuración se abren en paneles laterales (Depuración no tapa el juego). **Cómo jugar** es una página aparte
(`como-jugar.html`, se abre en otra pestaña): resume las instrucciones del disco en castellano y explica las
modificaciones, los comandos de las terminales y cómo conectar a ELVIN. `node tools/browser-layout.mjs <carpeta>`
la prueba en escritorio, notebook, tablet y celular (parados y acostados) y guarda capturas.

**Modificaciones opcionales (no son del original), activadas a pedido.** De entrada vienen prendidas todas, salvo los robots que
no matan, el tiempo infinito, las llaves y su truco (el mapa completo), que vienen apagados: se cambian en Opciones, en "Modificaciones", y al cerrar el panel empieza una partida nueva con lo elegido
(lo elegido queda guardado). Mientras están activas, el encabezado lo indica:

| Opción | Qué cambia | Tipo |
|---|---|---|
| Los robots, sus rayos y los orbes no matan (sólo las caídas) | `$9517`: `LDA $D01E` → `LDA #$00 / NOP` en la rutina de colisión | 3 bytes de código |
| Tiempo infinito | `$839A`: el reloj vuelve sin avanzar; `$83C5`: las penalidades (10 min por muerte, 2 por el teléfono) no cambian los minutos | 3 bytes de código |
| Textos del juego en castellano | 41 filas de texto reescritas con el mismo ancho (terminal, computadora de bolsillo, final, récord) y 8 letras nuevas (Á É Í Ó Ú Ñ ¿ ¡) en códigos libres del juego de caracteres de la terminal y el final (el de la computadora de bolsillo no tiene lugar: sus textos se redactaron sin tildes) | datos |
| Voz en castellano | "¡Destrúyanlo, mis robots!" y la bienvenida de Elvin al empezar, que cambia en cada partida: un comienzo y un remate elegidos entre 12 y 14 (sin repetir los últimos; uno es la traducción de "Otro visitante. Quedate un rato... ¡quedate para siempre!") y un ánimo entre 9 (tranquilo, amenazante, en un susurro, a los gritos, burlón, riéndose, encantado, enojado, aburrido) con otro tono, con subtítulo amarillo y en la línea de estado. La voz de Elvin es la de un hombre grande, pero no tan grave que no se entienda: la síntesis apenas más baja que la normal y el ánimo le cambia el tono la mitad que a los personajes. El motor de voz original corre igual y el audio de esas frases sale de grabaciones en castellano: con las voces claras, a 16 kHz y limpiadas como las de los personajes, por el canal aparte; sin ellas, de 4 bits por el mismo SID. Siempre dentro del tiempo de cada frase | sólo audio (y el subtítulo) |
| Torre ampliada | 50 salas nuevas (82 en total) en una torre de 16 pisos que se arma al azar en cada partida; el mapa del ascensor muestra 6 pisos y se desplaza al subir o bajar; al juntar todas las tarjetas (armar las 9, o según la opción encontrar las 36 piezas) aparece arriba de todo una puerta de salida, y cruzarla termina la partida con el final del juego ("MISIÓN CUMPLIDA"). Opción más fácil: la puerta abierta desde el principio | ganchos del emulador en 12 puntos del código, salas nuevas como datos |
| Centinela, el androide de la banda azul (con la torre) | Un robot flotante nuevo, del tamaño y estilo de los del juego (dibujo propio), con una banda azul, que habla en primera persona (la unidad de vigilancia de Elvin). Vive en pocas salas, otras en cada partida (al azar; nunca donde hay más de 3 robots): aparece en una esquina vigilando, se mueve solo y suave (subpíxeles, aceleración y frenado; se desliza como los robots y flota entre pisos), sigue al agente, se le acerca y se aparta. Mueve los brazos (12 poses con tablas de animación: se balancea, vigila haciéndose sombra, gesticula, saluda, sacude los puños, se tapa el visor, se agarra la panza) y el visor parpadea y se apaga entre sílaba y sílaba. Comenta lo que hace el jugador (camina, corre, salta, salta sobre un robot, esquiva robots, se cae, sube a una plataforma, revisa, encuentra, usa la terminal, se muere, se muere otra vez en la misma sala, se va) y recuerda todo (qué juntó y dónde, cuántas veces y dónde se murió, hasta qué piso llegó): 1547 frases, 104 escenas de tres frases y 62 frases con números, con voz digitalizada y subtítulo. Tiene ánimo: se enoja si el jugador va ganando o se acerca a la salida, se asusta si está muy cerca, se ríe cuando se muere y se pone contento si le va mal; el humor cambia lo que dice, cómo se mueve (saltitos, rabietas con pisotones, temblor, sacudones, rebotes), los brazos, el tono y la velocidad de la voz (por separado; tartamudea con miedo, se traba furioso) y el color de la banda y del subtítulo. No ataca ni choca | ganchos del emulador en 15 puntos, sprite 7 (dos bloques alternados), voz por el volumen del SID |
| Tuerca, Nabla y la banda (con Centinela) | La familia de Elvin: Nabla es su segundo y el más inteligente, y manda a Centinela; abajo, Tuerca y la banda (**Pico**, el loro robótico que vuela, se posa en los muebles, come, duerme, canta, se baña en las bañeras y delata al agente: vuela al hombro del jefe o, si no está, sale por la puerta a buscarlo y vuelve con él teletransportado; **Chaveta**, un diablito chupamedias (sin cuernos ni tridente), chiquito, histriónico y malvado, que se esconde detrás de los muebles, sólo ve su plataforma, se ríe a carcajadas y buchonea a todos para ganarse a los jefes: si no hay jefe, lo llama desde una terminal; y **la barra de Bulón**, cinco diablitos más, cada uno con su color, su sombrero y su forma de ser, con su propia dinámica de grupo). Dos personajes nuevos (dibujos propios) que viven con Centinela y hablan con voz y subtítulo propios. **Tuerca** es un androide chiquito (la mitad de alto que el agente) y miedoso: no vuela, camina por las plataformas y salta entre ellas (también sube de piso por el hueco de un ascensor), le tiene miedo a Centinela y a Nabla (se esconde detrás de un mueble, que lo tapa sólo donde tiene dibujo, y se asoma saltando por arriba o por un costado) y ayuda al agente a escondidas: le dice qué mueble tiene una pieza o una clave, cuáles están vacíos, por qué puerta salir, le avisa de los robots y de los disparos de Nabla y, cerca de una terminal, le susurra que la use. Si el mueble de la pista está lejos, lo lleva hasta ahí ("¡Vení, vení! ¡Seguime!"): camina (y salta) hasta el costado del mueble y se lo señala con una manito chiquita que flota sola, sin brazo, con el dedo estirado (para adelante, en diagonal para arriba, para arriba o en diagonal para abajo, lo que más se acerque; la de adelante, de 4 × 2 píxeles). Lo señala con todo el cuerpo, como se investigó: las fases de un gesto, la mirada que se adelanta a la mano, la anticipación y pasarse y asentarse. Primero mira el mueble, se agacha y toma envión; la mano sale del hombro, se pasa un poquito y vuelve, el cuerpo se inclina hacia el mueble y el otro brazo se va para atrás. Mientras dice la pista sigue señalando: da toquecitos ("¡ahí!"), cada tanto mira al agente y vuelve al mueble, y arriba del mueble titila una estrellita. Al terminar, la mano vuelve al hombro. Si la manito pasa sobre algo de su mismo color, cambia de color para que se vea. Si en el camino se asusta y se esconde, la pista queda para otra vez. Si el agente termina de revisar ese mueble antes (el juego lo borra), ya no está: no se lo muestra, baja la mano y no habla de él. También señala la puerta, el robot del que avisa y la terminal; Chaveta y los de la barra señalan igual, con su manito. Si lo lastiman (Nabla, o el rayo de un robot) queda duro y titila y se desintegra como el agente cuando lo toca un robot; después se rearma, se marea y llora a mares. **Nabla** es un triángulo negro invertido con un ojo robótico grande en el medio que sigue al agente: flota despacio como la esfera, habla poco (una o dos palabras, con voz grave y metálica) le dispara al agente (con aviso: "!", el ojo que se carga y una mira; si el agente se mueve, lo esquiva; si le da, lo mata como un robot, salvo con "los robots no matan") y a Tuerca si lo ve ayudando, y se acerca a los robots para cambiarles el programa con un rayo (los vuelve cazadores o tiradores); a veces reprograma al jefe, que queda un rato amable con el agente. Centinela es el jefe de Tuerca (le ordena que ataque, y Tuerca hace como que ataca) y le obedece a Nabla ("Sí, señor Nabla"), que le reporta a Elvin. Al empezar la partida ninguno de los tres conoce al agente (Centinela lo escanea, Nabla lo registra, Tuerca se sorprende); en otra sala lo reconocen y se acuerdan de lo que le vieron hacer. Distinguen al agente (el humano) de los robots, y a cada robot por su programa (Tuerca avisa cuál caza, cuál dispara, cuál patrulla); saben qué es cada mueble, de qué color es y para qué sirve, y siguen vivos mientras el agente revisa un mueble. Recuerdan qué tenía cada mueble y descubren lo que falta. 98 escenas entre ellos (496 renglones), 1935 frases sueltas, 112 frases con el nombre del mueble y, de los 19 muebles, para qué sirven y sus colores con la voz de cada uno. Todos repartidos al azar en cada partida, y espaciados: en casi la mitad de las salas no hay nadie, en la mayoría de las otras hay uno solo y en algunas dos (Centinela y Tuerca salen más seguido); la barra de Bulón completa, en una sola sala, y cada uno de los cinco, suelto, en alguna otra | ganchos del emulador en 13 puntos (programa de cada robot en `$55`-`$57`; el choque de `$9517`; los dos bucles de revisar un mueble, `$98A6` y `$99B7`, y los cuatro del ascensor, `$AD26`, `$AD53`, `$ADBA` y `$ADEA`), dibujos sobre la imagen, la misma voz que Centinela, ruido suave (simplex-noise) y sonidos de ZzFX |
| Terminales estilo Commodore 64 con comandos y ELVIN | En las terminales de seguridad la pantalla se ve como la de un Commodore 64 (borde celeste, fondo azul, letras celestes del propio juego, cursor que titila) y se escriben comandos en lugar de usar el joystick: `/HELP`, `ESTADO`, `REINICIAR`, `SIESTA`, `MENÚ` (1, 2, 3), `HORA`, `LIMPIAR`, `SALIR` (o `Esc`). Reiniciar y siesta eligen la misma opción del menú original y aprietan fuego: el juego decide si hay clave y la gasta. Lo que no es un comando ni BASIC contesta `?SYNTAX  ERROR`, como el C64. ELVIN, la IA de las terminales, quedó apagado (la página no lo usa y el servidor lo carga sólo con `IM_TERMINAL_IA=si`); cuando estaba, era la computadora central de la fortaleza: con `npm start` y una clave de la API de Anthropic contesta Claude (Opus 5.5) en personaje, con el estado de la partida, y puede pedir esas acciones; sin conexión, ELVIN dice qué falta. El encabezado de la terminal y la página dicen si está "conectada a ELVIN". Opción "terminales sin clave" (truco, prendida de entrada): siesta y reinicio funcionan siempre y no gastan claves. La siesta se ve: los robots y la esfera quedan quietos unos 15 segundos con "Z" arriba, y Centinela se apaga, se cae y ronca; también se duermen Nabla, Chaveta y los diablitos de la barra que todavía son leales (los que perdieron la lealtad, o los liberados, siguen despiertos; Tuerca y Pico nunca se duermen) | ganchos del emulador en 8 puntos, pantalla y "Z" dibujadas sobre la imagen, IA en el servidor local |
| Tarjetas de liberar (con la banda) | Nueve tarjetas nuevas (dibujo propio: el personaje y un candado abierto), una por personaje (Centinela, Tuerca, Pico, Chaveta y los cinco diablitos de la barra), escondidas en un mueble vacío de nueve salas de la torre; al revisarlo sale el cartel de las claves del juego con el dibujo de la tarjeta. En una terminal, `LIBERAR <NOMBRE>` (o `LIBERAR TODOS`) la carga y libera a ese personaje: ya no recibe órdenes de Nabla (ni la de la siesta), pierde la lealtad y ayuda y defiende al agente aunque lo vigilen, hasta el loro. Los liberados, y los que perdieron toda la lealtad por el maltrato, desarman los robots del juego (avisan "¡Voy a desarmar los robots!", los frenan y los desarman con chispas). Mientras lo desarman, al robot le asoman los cables por el cuello y le saltan los tornillos. Después se parte en la cabeza, el cuerpo y la pata, cada una con su dibujo, que caen al piso unidas por cables de colores (los que se estiran de más se cortan con chispas), y deja de funcionar, también al volver a la sala. Centinela le da un golpe con todo el cuerpo: toma envión, se tira, le arranca la cabeza con la pinza y la suelta. Si no quedan robots, atacan a Nabla (le tiran tuercas; Pico lo picotea y Centinela le da su golpe: cada golpe lo aturde y con tres se apaga un rato); si Nabla le apunta al agente, el más cercano le corta el disparo con una tuerca. Centinela liberado queda contento, con la banda verde. Sin la terminal de comandos, las tarjetas se cargan solas al usar una terminal | ganchos del emulador en 11 puntos (el cartel de "nada", `$98FA`, sigue por el de las claves, `$9956`, con el dibujo en `$5000`; los robots desarmados se sacan de la lista de la sala, `$54`), dibujos sobre la imagen, voz y sonidos de ZzFX |
| Las tres llaves de colores y la puerta de Elvin (con Centinela) | Una llave roja, una verde y una azul (dibujo propio), escondidas en un mueble vacío de tres salas distintas de la torre (otras en cada partida); al revisarlo sale el cartel de las claves con el dibujo de la llave, pintada de su color, y arriba a la derecha de la sala tres llavecitas muestran cuáles tiene el agente. En alguna sala que no sea de los dos pisos de abajo está la puerta de Elvin: una puerta doble de metal de 22 × 36 píxeles con tres cerraduras de colores y una lamparita, pintada sólo sobre el fondo de la sala. Frente a ella, ARRIBA mete las llaves de a una (clic: el ojo de la cerradura se pone blanco); sin las tres, la lamparita titila y dice cuáles faltan ("FALTAN 2: VERDE Y AZUL"); con las tres, se pone verde, las hojas se corren, sale luz, los robots se quedan quietos, Nabla no dispara y la partida termina con "MISIÓN CUMPLIDA". Tuerca da pistas (el mueble de la sala que tiene una llave o para qué lado queda la próxima, y la puerta), los demás lo comentan (Centinela se enoja, Nabla lo registra) y en la terminal de comandos `LLAVES` dice cuáles tiene, cuáles faltan y en qué piso está la puerta. **Truco de las llaves** (opción, apagada de entrada, como los robots que no matan y el tiempo infinito; terminales sin clave viene prendida): el agente empieza con las tres llaves (no queda ninguna escondida), el mapa del ascensor muestra toda la torre y, con la tecla `M` (el botón "Mapa" o Select del gamepad), aparece o desaparece (empieza oculto) un mapa de los 16 pisos (cada piso en 5 líneas, arriba, del lado contrario al agente) que señala la sala de la puerta (pintada, titilando en amarillo y rojo) y dónde está el agente | ganchos del emulador en 14 puntos (el cartel de "nada", `$98FA`, sigue por el de las claves, `$9956`, con el dibujo en `$5000`; el cartel se borra en `$99CD` o al morir en `$99BB`; el final de la salida de la torre, `$AAD9`), dibujos sobre la imagen, voz y sonidos de ZzFX |
| Charlar con los personajes (con Tuerca y Nabla) | Cerca de un personaje (Centinela, Tuerca, Nabla, Pico, Chaveta o los de la barra) aparece un globito arriba de su cabeza; con la tecla de hablar (`H`, el botón "Hablar" o los botones 5 y 6 del gamepad) se abre un menú, como una pantalla del C64, con hasta ocho temas (primero lo recién destapado y los que todavía no se hablaron) y "Chau". El juego se para mientras se elige (flechas y Enter, el número, el joystick o un clic). El agente dice lo suyo en el subtítulo ("AGENTE: ...", sin voz: en el original no habla) y el otro contesta con su voz; la charla sigue hasta que el agente se despide, se mueve o el otro se va, y mientras dura nadie más empieza a hablar. Lo que se dice tiene consecuencias: Tuerca da pistas de las llaves y de la puerta (si un jefe lo ve, queda mal); a Centinela los halagos, las provocaciones y las amenazas le cambian el humor (contento, se le escapa dónde está la puerta); Nabla acepta una tregua o se enoja y ataca; Pico, con una galletita, promete no avisar un rato y cuando ve al agente se hace el distraído ("¡Pico no vio nada!"); Chaveta promete no buchonear (el leal sale corriendo a buchonear) y con un "¡Bu!" se desmaya; tratarlos bien les baja la lealtad a la familia; delante de un jefe, el que ya no es leal no puede charlar ("¡Shh! ¡Nos miran!"). Ellos también preguntan cada tanto ("¿Somos amigos?", "¿Quién te manda?", y Nabla toma examen: "¿Cuánto es siete por ocho?"): arriba aparece "H: CONTESTAR" y la respuesta cambia lo que pasa (la buena a Nabla, una tregua; la mala, un rayo); sin respuesta, se ofenden o se ríen. A los que ya no son leales (y a Centinela liberado, que ya no ataca y ayuda) se les puede preguntar "¿Cómo salgo de acá?" y "¿Dónde está...?" (llave, puerta, pieza, clave, tarjeta, terminal, Elvin): dicen para qué lado queda y lo señalan; el leal se niega, el que duda contesta vago y Nabla nunca ayuda. Cada tanto alguno se acerca a hablarle al agente o va a un mueble a mostrárselo y dice algo de él. "¿Por qué estás acá?" cuenta cada vez un poco más de la noche del rayo (el guion, en `reverse-engineering/rooms.md`) y, con cuatro versiones juntadas, Nabla suelta su secreto. Todas las frases tienen voz (8360 en total) | ganchos del emulador en 3 puntos (`$38D2`, `$724C`, `$A248`), el menú dibujado sobre una copia de la imagen |
| El amor de Tuerca (con la barra) | Tuerca está enamorado de Clavija, la estratega de la barra, y la historia avanza de a poco cada vez que los dos están en la misma sala (se cruzan en tres salas por lo menos): el flechazo; el cortejo tímido (la mira de reojo y baja la vista si ella lo mira, le regala una arandela lustrada o una flor de cable, le recita un poema que no rima, le canta una canción de "bip" y la sigue, y ella se le escapa con los ojos en blanco); la declaración, tartamudeando, y el no (se le parte el corazón, llora y se esconde); el momento oscuro; el rescate (Nabla le apunta el rayo a Clavija, o Centinela la quiere castigar, y Tuerca se planta delante: el rayo le da a él, que aguanta, y ella le da un beso); el sí (ahora es ella la que baja la vista) y los novios (la mancha, el paseo). Ya héroe, les habla a todos y los guía en fila hasta un mueble que le sirve al agente. Celos de Remache (lo corre y lo empuja hasta que Tuerca se le planta), de Tuerca (cuando ella le coquetea a otro), de Clavija y la envidia de Chaveta. Temas y preguntas nuevas en la charla. Lo que sienten se ve en los ojos y se oye en la voz. 22 escenas nuevas (50 versiones, 282 renglones) y 182 frases sueltas, todas con voz | planes de Tuerca y de los diablitos, el rayo que se intercepta y los ojos, sobre los ganchos de los personajes; dibujos sobre la imagen |

**Botón "Orientar piezas" (o `F9`), otra modificación pedida.** Se usa en cualquier momento de la partida. Endereza
todas las piezas encontradas: hace con toda la lista lo que la opción "CORRECT ORIENTATIONS OF LEFTMOST PIECES" del
teléfono (`$7F80`) hace con las dos piezas de la ventana de memoria. No cuesta los 2 minutos del teléfono. Las piezas
quedan con la marca roja del teléfono; los colores igual tienen que coincidir. Usa las rutinas del propio juego
(`$9C7D`, `$3F16`) y no cambia su código. Se aplica en el ascensor, en un pasillo o con la computadora de bolsillo
encendida y el guante libre; desde una sala, al volver al pasillo. Una vez usado, el encabezado lo indica. Probado:
con las cuatro piezas de un rompecabezas orientadas, encimarlas con el guante da la letra de la clave sin voltear
nada; sin orientar, el juego responde "NO SE PUEDEN ENCIMAR" (`tests/pieces.test.mjs`, capturas en
`tests/browser/piezas/`).

**Torre ampliada.** Se empieza abajo de todo; las salas originales y las nuevas se mezclan en la torre. El motor sigue
viendo su mapa de 9 × 6 y la modificación le muestra una ventana de 6 pisos que acompaña al ascensor (el ascensor lee el
dibujo del mapa, así que correr la ventana es una traslación). La sala nueva que se juega se copia en `$0400` (memoria
libre) y al salir se guarda con su estado (muebles revisados, plataformas). Las 50 salas nuevas se diseñaron con las
piezas del juego (pisos, plataformas móviles, muebles, terminal, robots, orbe) en 7 estilos y cada una está validada:
desde cada puerta se llega a la otra y a todos los muebles (`tools/rooms/`, hojas de contacto en `tests/browser/salas/`).
Si el agente queda encerrado en una sala, `Esc` (rendirse) repone sus plataformas, como en el original. Detalle:
`reverse-engineering/rooms.md`.

**Centinela, el androide de la banda azul.** Es un robot flotante dibujado para esta versión (no es el robot del
juego): un sprite multicolor del mismo tamaño que los robots, con los dos colores que cada sala les da a sus robots y
la banda, el visor y la llama en su color propio. Habla él, en primera persona: es la unidad de vigilancia de Elvin, un
cortocircuito lo hizo pensar y la banda azul es la cinta aislante que le sostiene los circuitos. Cada cuadro se arma en
el momento (`src/game/android-art.js`): la cabeza según hacia dónde mira, el cuerpo y dos brazos con pinzas en 12 poses,
animados con tablas de poses y demoras como en los juegos de la época (se balancea, se hace sombra para vigilar,
gesticula al hablar, saluda, sacude los puños, agita los brazos, levanta las manos, se tapa el visor, se agarra la
panza de risa), con poses intermedias entre las lejanas; el visor parpadea y se apaga entre sílaba y sílaba. Usa el
sprite 7, libre en las salas con hasta 3 robots, y dos bloques que sólo usan la computadora de bolsillo y la vista del
ascensor, prestados mientras el agente está en esa sala: dibuja en uno mientras se ve el otro, justo después de que el
juego espera el cuadro (con el haz en el borde de abajo), así nunca se ve cortado. El VIC-II emulado no registra sus
colisiones, así que el juego nunca lo ve tocar al agente. Se mueve con una grilla armada con las plataformas de cada
sala, con posición de subpíxeles, aceleración y frenado: vigila desde una esquina, sigue al agente a distancia, se
acerca si se queda quieto o revisa un mueble, se aparta si se le viene encima y se desliza por su piso con pausas y
giros, como los robots (medidos en el juego). Ve todo lo que hace el jugador en cualquier sala (puntos del código del
juego) y lo recuerda. Su ánimo son tres pesos (ira, miedo y alegría, `src/game/android-mood.js`) que mueve cada cosa que
pasa y que vuelven solos a su nivel con el tiempo; el que domina decide si está tranquilo, contento, riéndose, enojado,
furioso o asustado, y con eso elige las frases, cómo se mueve (lo enfrenta, huye, tiembla, da saltitos de contento o,
enojado, hace rabietas: se agacha, toma impulso, da un pisotón en el aire con vapor por las orejas, "#@$%!" y polvo, y
se sacude con los puños en alto; ya no da vueltas), qué hace con los brazos y cómo suena: el tono y la velocidad cambian por separado (más grave y lento enojado, grave, áspero y trabado
furioso, agudo, rápido, tembloroso y tartamudo asustado, agudo y cantarín contento).
Habla con voz sintetizada en castellano con un efecto de máquina (`tools/android/`), que sale por el volumen del SID como
la de Elvin: frases sueltas, escenas de tres frases seguidas (se presenta, cuenta su historia, llama por radio a Elvin…)
y frases con números armadas con las grabaciones de 0 a 99 ("veintiuna piezas", "veintiún muebles"). Lo que dice
aparece en el borde de abajo con las letras del propio juego (el subtítulo se dibuja sobre la imagen; el C64 no lo
dibuja).

**Terminales estilo Commodore 64 y ELVIN.** Al usar una terminal de seguridad la pantalla pasa a ser la de un
Commodore 64 (se dibuja sobre la imagen, como los subtítulos; debajo, el C64 sigue mostrando su monitor) y el teclado
escribe comandos (`src/game/terminal.js`). Los comandos que tocan el juego no lo reimplementan: eligen la opción del
menú original (`$8A`) y aprietan fuego en el bucle del menú (`$9F68`), así el juego revisa la clave, la descuenta y
hace lo suyo; la terminal lee su veredicto (`$A1D1`) y lo informa. Con "terminales sin clave" (truco, prendido de entrada) se le
presta una clave al juego justo antes y el contador vuelve a su valor después: siesta y reinicio funcionan siempre. La
siesta deja quietos a los robots y a la esfera unos 15 segundos (lo que dura en el original); ahora se ve, con unas
"Z" que salen de cada uno, y Centinela se apaga: deja de volar, se cae y rebota en una repisa, no habla, ronca a veces
y se despierta enojado (ver más abajo). Con la banda, también se duermen Nabla y los diablitos que todavía son leales
(ver "La pandilla"). Con la banda, además, `LIBERAR` carga las tarjetas de liberar (ver "Las tarjetas de liberar").

**Siesta de Centinela, rencor y burlas.** Con la siesta se apaga de golpe (llama y visor apagados), se cae con
gravedad hasta la repisa de abajo, rebota cada vez menos y, si lo sostiene sólo el borde, se resbala y sigue cayendo;
dormido no habla y a veces ronca (un ronquido sintetizado). Al despertarse vuelve a volar y queda enojado un rato: 25
segundos, 10 más por cada siesta y furioso desde la tercera; lo dice, habla del rencor mientras le dura, se acuerda de
cuántas siestas le dieron y dónde, y amenaza si ve al agente en una terminal. También se da cuenta de las ayudas que
tiene activadas el jugador (robots que no matan, tiempo infinito, terminales sin clave, salida abierta) y se burla de
ellas. Su voz cambia según el humor y la frase: pausas (largas enojado, apurado con miedo), ritmo (saltarín contento,
que se acelera asustado, golpeado enojado), grito (furioso y en algunas frases), susurro y amenaza (el rencor),
risa entrecortada y burla (`reverse-engineering/rooms.md`).

**BASIC del C64 en la terminal.** Además de los comandos, las terminales entienden el BASIC del Commodore 64 (`src/game/basic.js`, un intérprete propio que imita al BASIC V2; no usa la ROM): `PRINT 2+2` se ejecuta enseguida y `10 PRINT "HOLA"` / `20 GOTO 10` arma un programa que se corre con `RUN` (`LIST`, `NEW`, `CONT`). Tiene PRINT con `;` `,` TAB( y SPC(, LET, GOTO, GOSUB/RETURN, IF...THEN, FOR...NEXT con STEP, ON...GOTO/GOSUB, INPUT, GET, DIM, DATA/READ/RESTORE, DEF FN, END, STOP, CONT, CLR, POKE, PEEK, SYS 64738 y las funciones del C64 (ABS, INT, RND, SQR, SIN, LEN, LEFT$, MID$, CHR$, STR$, VAL, FRE, TI$...). Escribe los números y los errores como el C64 (`?SYNTAX  ERROR IN 20`, `READY.`). `POKE 53280`/`53281`/`646` y los códigos de color de `CHR$` cambian el borde, el fondo y las letras de la terminal; el resto de la memoria de PEEK y POKE es propia (no toca la del juego). `Ctrl+C` corta un programa (el RUN/STOP del C64) y `Esc` sale de la terminal aunque esté corriendo. Lo que se escribe se corrige como en el editor del C64: las flechas izquierda y derecha (e Inicio y Fin) mueven el cursor, Retroceso borra lo de antes del cursor, Supr lo de debajo y lo que se tipea se inserta donde está el cursor. Lo que está en castellano no se confunde con BASIC ("LISTAME LAS SALAS" va a ELVIN).

**Sprites en el BASIC de la terminal** (`src/game/sprites.js`), para recrear los programas de los manuales del C64: los mismos registros del VIC-II (`V=53248`: posición en `V+2*N` y `V+2*N+1`, `V+16` para X mayor que 255, `V+21` cuáles se ven, `V+39+N` el color, `V+23`/`V+29` doble de alto y de ancho, `V+28` multicolor con `V+37`/`V+38`, `V+27` detrás de las letras, `PEEK(V+30)`/`PEEK(V+31)` los choques, que se borran al leerlos) y los punteros en `2040+N` (los 63 bytes del sprite en puntero×64: 13 es 832). Todo en la memoria del BASIC, no en la del juego. X=24, Y=50 es la esquina de la pantalla, el borde tapa a los sprites y el 0 queda encima del 7. Con algún sprite prendido el BASIC corre a la velocidad de un C64 (unas 20 instrucciones por cuadro; si no, los programas de la época pasarían volando). `SPRITES` muestra la ayuda y `SPRITES DEMO` carga un ejemplo (un plato volador que rebota hasta que se aprieta una tecla). Al salir de la terminal los sprites se apagan. En las comillas también se entienden las teclas especiales como se transcriben los listados: `{CLR}`, `{HOME}`, `{DOWN}`, `{UP}`, `{LEFT}`, `{RIGHT}`, `{RVS ON}`, `{RVS OFF}` y los colores (`{RED}`, `{WHT}`, `{LBLU}`...), con repetición (`{3 DOWN}` o `{DOWN*3}`).

**Centinela y los muebles, la terminal y los robots.** Sabe qué mueble tiene el agente al lado (el tipo y el tamaño salen de la tabla de muebles del juego, `$232C`) y lo comenta una vez por visita, al acercarse o al revisarlo: la cama, la cómoda, la máquina de golosinas, el escritorio, la chimenea, el sillón con su velador, la bañera, el lavatorio, el inodoro, la lámpara, el sofá, el archivero, el televisor, la biblioteca, la computadora y la heladera (y los aparatos que no se distinguen bien, sin nombrarlos). Mientras el agente revisa, sigue hablando de ese mueble (si la revisión dura, otra frase de ese mueble o "¿Todavía revisando la heladera? Qué paciencia."), y al terminar comenta lo que salió con el nombre del mueble ("No había nada en el inodoro. Te lo dije.", "Encontraste una pieza en la cómoda. No me gusta nada."): las frases se arman como las de los números, con el nombre del mueble grabado aparte. Cerca de la terminal avisa; si ya lo durmieron, le ruega que no la use ("¡Perdón, perdón, los amo!"). Si el agente se va por una puerta, lo amenaza ("No vas a volver al ascensor"); si un robot está cerca en su piso, le grita que dispare ("¡Androide, comando disparar!"), y si el agente cae en el piso de un robot, que lo atrape ("¡Androide, atrapalo!").

**Humo y música.** Cuando Centinela se enoja le sale humo por las orejas: bocanadas grises que salen de cada costado de la cabeza, suben, se abren, crecen y se oscurecen (furioso, más seguido y más oscuro). Furioso, además, tira chispas: blancas, amarillas, naranjas y rojas, con su estela, que salen para todos lados y caen. Cuando está contento le salen claves de sol que suben meciéndose arriba de la cabeza (negras sobre lo claro, blancas sobre el borde). Se dibujan sobre la imagen terminada, como los subtítulos.

**Tuerca y Nabla: los tres personajes.** Antes de escribirlos se leyó sobre teatro y cine, para que los tres se distingan por cómo se mueven, cómo hablan y cómo se tratan, no sólo por lo que dicen:

- **El estatus** (Keith Johnstone, *Impro*): quien tiene estatus alto se mueve poco, habla corto y sostiene la mirada; quien lo tiene bajo se mueve todo el tiempo, se disculpa, habla de más y no mira a los ojos. Nabla es el de menor rango y el de estatus más alto en todo lo que hace; Tuerca es estatus bajo puro, y Centinela, el jefe, actúa estatus alto pero lo pierde (le tiene miedo a la siesta y al silencio de Nabla).
- **La commedia dell'arte:** Centinela es un Capitano (el militar fanfarrón que se jacta y es cobarde en el fondo) y Tuerca un zanni, el sirviente, con su humor físico.
- **El sirviente de dos amos** (Goldoni): Tuerca le dice que sí a Centinela y ayuda al agente a escondidas; si el jefe lo pesca dando pistas, inventa excusas (la escena "pillado").
- **En el cine, el "dragón" del villano:** el ejecutor callado que es más temible que su jefe (Nabla), y la pareja de villano y secuaz torpe para el chiste (Centinela y Tuerca). Los tres juntos son un trío de villanos (el jefe, el músculo y el tonto) con un giro: el tonto está del lado del agente.

**Animación, juegos y dibujitos de los 80 y 90.** Para las animaciones y las peleas entre ellos se investigó cómo se resolvían en los juegos y los dibujitos de esa época:

- **Anticipación** (uno de los doce principios de la animación de Disney, Frank Thomas y Ollie Johnston, *The Illusion of Life*, 1981): antes de una acción, un movimiento que la anuncia. Nabla no dispara de golpe: un "!" arriba (la alerta de los juegos de espías de 1987), el ojo que se carga y una mira de puntos durante un segundo; el rayo va adonde estaba el agente, así que se puede esquivar (como los jefes de los juegos de los 80, que avisan antes de atacar).
- **El golpe que titila** (el "flash" de dolor de los juegos de 8 y 16 bits): cuando el rayo no mata, el agente titila con los mismos colores de su muerte en el juego. Tuerca herido hace la animación del agente cuando lo toca un robot (titila y se desintegra de a píxeles) más el chiste de la electrocución de los dibujitos, que muestra los "huesos" (los rayos X: acá, el engranaje y el chip).
- **Los símbolos de las historietas** (Mort Walker, *The Lexicon of Comicana*, 1980): gotitas de sudor con los nervios, estrellitas del mareo, nubecitas de polvo detrás de quien sale corriendo, rayitas de temblor y "#@$%!" para los insultos. Del manga: la venita de enojo de Nabla y las lágrimas a mares de Tuerca (las grandes son de comedia).
- **Los secuaces de los villanos de los dibujitos:** el jefe que reta a sus secuaces todo el tiempo y se lleva el mérito ("¡Eso! ¡Idea mía!"); los secuaces que discuten como un matrimonio viejo pero se cuidan (Nabla, que le dispara a Tuerca, también para al jefe cuando se pasa: "Suficiente."); el segundo que en realidad manda (Nabla, más inteligente que el jefe, lo reprograma como correctivo: "Correctivo aplicado."); y los chistes que se repiten en cada capítulo ("Disparo de advertencia.", "Esto va en el reporte.", "¡Perdón, perdón!").

Cómo se ve: Tuerca baja la vista cuando el jefe le habla, tiembla con miedo, festeja con saltitos y claves de sol chiquitas, y una sola vez se planta: cuando Nabla lo quiere reprogramar ("¡Mis circuitos son míos!"), echa vapor y el rayo rebota en chispas. Nabla nunca retrocede: si el agente se le acerca entrecierra el ojo y dice "Alejate."; parpadea despacio, como un obturador; enojado echa vapor oscuro y el borde se pone rojo. Centinela no anuncia a Nabla: le habla y no recibe respuesta ("Nabla, decí algo. Me da miedo cuando no hablás."). Con la siesta de la terminal, Nabla también se duerme (ojo cerrado, "Z"), pero Tuerca no (tiene una pila aparte) y aprovecha para hablar tranquilo y reírse bajito de los otros dos.

Voces (síntesis de Windows, `tools/android/lines.json` → `speakers`): Centinela con Microsoft Raúl; Tuerca con Microsoft Sabina, más aguda y rápida, con temblor y tartamudeo; Nabla con Raúl mucho más grave y lento, con modulación en anillo (suena metálico). Los subtítulos llevan el nombre de quien habla en las escenas y un color por personaje (verde claro Tuerca, rojo claro Nabla).

**Voces claras** (opción, prendida de entrada): las voces de los personajes ya no pasan por el volumen del SID (4 bits, el límite del C64) sino por un canal aparte de alta definición: grabaciones a 16 kHz (el doble de banda: se entienden las "s", las "f" y las "t"), limpiadas (filtro de graves, realce de la zona de la inteligibilidad, compresión y nivel parejo) y guardadas en Opus a 16 kbit/s (60 MB para las 11.891 frases, casi 8 horas de voz, con las dos rondas de diálogos: la charla, las llaves, la puerta, Centinela liberado y la historia; en ADPCM de 4 bits ocupaban 287 MB y `build/app.js` pesaba 289 MB). Las codifica `tools/android/make-voice.mjs` con el codificador de Opus de Chrome (WebCodecs, sin instalar nada) y en el juego las decodifica `src/audio/opus.js` con opus-decoder (libopus en WebAssembly, que viene adentro del JavaScript: anda también abriendo `index.html` desde el disco); cada frase empieza con el decodificador limpio, así suena siempre igual. En el juego, el humor de cada frase (tono, velocidad, susurro, temblor) se calcula en punto flotante, con un filtro antialias de orden 8 e interpolación cúbica, y el timbre de máquina es un eco metálico cortito (2,5 ms) en vez de la distorsión. Mientras alguien habla, la música y los ruidos del juego bajan un poco (al 60 %, como en la radio) y cada voz sale del lado de la pantalla donde está quien habla (estéreo). Apagada, las voces suenan como en el C64. La voz de Elvin al empezar (la bienvenida y "¡Destrúyanlo, mis robots!") sale igual de clara: antes iba a 4 bits y 8 kHz, con la síntesis un 25 % más grave y un ánimo que la bajaba todavía más, y se oía apagada y muy grave; ahora va a 16 kHz, con el mismo tratamiento y por el mismo canal (al medio), más fuerte (los gritos, no más que antes) y no tan grave: la síntesis apenas un 5 % abajo, el ánimo la cambia la mitad y el tono de cada partida va de 0,98 a 1,10 (medida, la voz pasó de 92 a 105 Hz en promedio). Como en el C64, sigue saliendo de 4 bits por el SID.

Reprogramar a los robots: cada robot tiene un registro de 6 bytes en `$55` + 6k (el puntero a su programa en `$2112`-`$2211`, la velocidad, el comando actual, su lugar en la pantalla); `$2212` tiene los 32 comienzos de programa. Nabla cambia el programa como lo arma el juego al entrar a la sala (`$A6BD`): el robot sigue desde donde está con el programa nuevo. Ver `reverse-engineering/rooms.md`.

Escondite: los muebles son transparentes donde no tienen dibujo (se mide píxel a píxel en la imagen del VIC-II): Tuerca elige, entre los muebles de su plataforma, el lugar que más lo tapa (un velador finito no sirve; una heladera, sí) y se esconde por arriba (se asoma saltando por encima) o por un costado (se asoma por el borde, con medio cuerpo afuera).

**La mente de los tres: memoria, lo que ven y cómo miran** (`src/game/mind.js`). Para darles más vida se investigó en guiones de teatro (ciencia ficción, comedia y drama), historietas, dibujitos, escuelas de animación y estudios de la voz y de la mirada:

- **Memoria y reconocimiento** (la *anagnórisis* del teatro griego: el momento en que un personaje reconoce a otro). Al empezar la partida nadie conoce al agente: Centinela lo escanea (la pupila le barre el visor) y se presenta como ante un desconocido ("No figurás en mis registros"); Nabla lo registra con la mira ("Humano. No registrado.", con un "¿bip?"); Tuerca hace la doble toma de los dibujitos (Tex Avery: lo mira, mira para otro lado como si nada y vuelve de golpe, con los ojos grandes, las cejas arriba y "!") y pregunta "¿Un humano? ¿Uno de verdad?". En otra sala lo reconocen: Centinela lo piensa un momento ("...", mirando para otro lado) y "¡Vos! Te reconocí enseguida." (con la campanita de la idea); Tuerca se alegra ("bip-bip-bip" y un parpadeo lento, de cariño); Nabla: "Te recuerdo.". Recuerdan lo que le vieron hacer (lo más memorable primero: una muerte, una pieza, un rayo esquivado, un salto sobre un robot, la terminal, qué mueble revisó) y lo sacan una sola vez cada cosa: en comedia, un chiste que vuelve ("callback") funciona si trae algo nuevo, y repetido aburre. Centinela además ve todo por las cámaras, así que al conocerlo une la cara con lo que ya había visto ("Así que vos sos el que revisó la heladera."), y guarda la cara en el registro de Elvin: Tuerca y Nabla, aunque no lo hayan visto, lo reconocen por eso ("Centinela te describió. Coincide."). Si Nabla o Tuerca lo ven por primera vez con el jefe en la sala, el jefe se lo presenta (escenas "chisme"; con Tuerca, un *aparte* de teatro: Tuerca le susurra al agente sin que el jefe lo oiga).
- **El agente no es un robot.** Cada uno distingue al humano (el intruso) de las máquinas de Elvin, y a cada robot por lo que hace su programa (la tabla `$2212`: los que cazan, los que disparan, los que patrullan, los que vigilan): Tuerca le avisa al agente qué robot es cuál ("Tranquilo, ese patrulla nomás. Pero no lo toques.") y, si Nabla le cambia el programa a uno, "¡Ojo! ¡Ese robot ahora es distinto!". Nabla escanea con una mira de esquinas: roja para el humano, celeste para un robot ("Unidad propia."), amarilla para un mueble.
- **Los objetos: qué son, de qué color y para qué sirven.** El color sale del dibujo del mueble (el que más tiene en la imagen del VIC-II, sin el fondo), con el nombre en masculino o femenino según el mueble ("la heladera blanca", "el sillón blanco"). Cada uno lo dice a su manera: Tuerca, como un chico ("¡Mirá, la heladera! ¡Es blanca!" y "Sirve para enfriar la comida. ¡Y la pizza!"); Nabla, como un escáner ("Análisis: heladera. Color: blanco." y "Función: enfriar."); Centinela, el dueño de todo ("Es blanca. Sirve para enfriar. Como mi corazón.").
- **Mientras el agente revisa un mueble.** El juego original mueve a los robots desde la interrupción de cada cuadro (`$82E7` → `$8ECA`), así que siguen andando mientras el agente revisa; lo que se quedaba duro eran los tres personajes, porque se movían desde el bucle de la sala, que en ese momento no corre (el juego espera cada cuadro en `$98A3` y, con el resultado, en `$99B4`). Ahora también se mueven desde esos dos bucles: se acercan, miran lo que revisa, Tuerca lo apura ("¡Dale, dale, que viene el jefe!") y Nabla cuenta el tiempo ("Uno... dos... tres.").
- **Los ojos** (lo que más vida les da, según los animadores): no se deslizan, saltan de una cosa a otra (las sacadas) y se quedan un rato en cada una; escuchando sostienen la mirada y hablando la corren más seguido; con miedo saltan sin parar (el modelo de "Eyes Alive", Lee, Badler y Badler, 2002); quien escucha mira a quien habla (salvo Tuerca con el jefe: baja la vista, estatus bajo). Parpadean como la gente: unas 17 veces por minuto en reposo, 26 hablando y 4 o 5 concentrados (Bentivoglio y otros, 1997), más seguido con miedo; casi siempre que la mirada salta lejos (Evinger y otros, 1994; en animación, "un parpadeo en cada giro de cabeza"); despacio si están contentos, dos veces seguidas si no lo pueden creer (Nabla cuando el agente lo esquiva). Los ojos llevan a la cabeza: Centinela, que ahora tiene una pupila en el visor, primero mira y unos cuadros después gira, parpadeando. Visor entrecerrado enojado, bien abierto asustado; Nabla enfoca como un lente (la pupila se abre y se cierra al cambiar de blanco) y su párpado es mecánico y lento.
- **El cuerpo** (los doce principios de Disney y *The Animator's Survival Kit* de Richard Williams): Tuerca tiene cejas (preocupadas con miedo, fruncidas enojado, bien arriba sorprendido: en las historietas, las cejas y los ojos son la mitad de una cara), se agacha antes de saltar (anticipación), la antena sigue de largo cuando arranca o frena y vuelve como un resorte (acción superpuesta) y quieto respira; nunca quedan duros porque un ruido suave (simplex noise, como el sistema Improv de Ken Perlin para actores virtuales, 1996) les mueve un poco los ojos, el cuerpo y la antena (la "pose en movimiento").
- **La voz.** Tuerca y Nabla cambian la voz con lo que sienten, como en los estudios de la emoción en la voz sintética (Murray y Arnott, 1993): con miedo, más aguda, rápida y entrecortada; llorando, lenta y apagada al final; contento, saltarina; Nabla enojado no grita: suena más metálico (la modulación en anillo de los Daleks de la BBC, 1963) y más pausado. Los puntos suspensivos son pausas de verdad (las pausas de Harold Pinter: la amenaza está en lo que no se dice), el aparte va en voz baja, y antes de algunas frases hay bips de sintetizador, como hacía Ben Burtt con R2-D2 y WALL-E ("titiritero de sonido"): "bip-bip" reconocido, "¿bip?" desconocido, el barrido del escáner, la campanita de la idea, los bips alegres de Tuerca.
- **Los personajes, con lo que quieren** (Stanislavski: cada personaje tiene un objetivo que mueve todo lo que hace; Pixar: "el público admira a un personaje más por intentarlo que por lograrlo"). Centinela quiere que Elvin lo felicite y le teme a que Nabla lo reemplace; Tuerca quiere ser libre y tener un amigo, y se anima aunque tenga miedo; Nabla quiere el mando y habla como una calculadora. Escenas nuevas: **la regla de tres** (a la tercera vez que Nabla le erra al agente, el jefe le dice la excusa antes que él: "Error de...", "¡De cálculo!", "...Correcto."); **las primeras lágrimas** (como los robots de *R.U.R.* de Karel Čapek, 1920, que aprenden a sentir, y la risa y el llanto juntos del grotesco criollo de Armando Discépolo: "La otra vez me salió agua de los ojos. ¿Es normal?", "Fallo de refrigeración.", "Eso se llama llorar, Tuerca. Pasa."); **el retruco** (como los duelos de insultos de *The Secret of Monkey Island*, 1990, con frases propias: el jefe insulta al agente y Tuerca, escondido, le sopla la respuesta); y Tuerca como el que ayuda en secreto (Brain en *Inspector Gadget*, 1983) o el secuaz bueno y miedoso (Larguirucho en *Hijitus*).

**Librerías de JavaScript** (licencias MIT, en `LICENCIAS-TERCEROS.md`): [simplex-noise](https://github.com/jwagner/simplex-noise.js) 4.0.3 para el ruido suave (con la semilla de la partida, así las pruebas dan siempre lo mismo) y [ZzFX](https://github.com/KilledByAPixel/ZzFX) 1.4.0 para los bips (copiado en `src/audio/zzfx.js` y adaptado: sin AudioContext, a 8000 muestras por segundo y 4 bits, por el mismo canal que las voces). Las voces las decodifica [opus-decoder](https://github.com/eshaz/wasm-audio-decoders) 0.7.12 (MIT, con libopus en WebAssembly, de licencia BSD). Se miraron y no se usaron: [Tone.js](https://tonejs.github.io/) (efectos de voz en vivo, pero pesado; el canal de las voces ya hace tono, velocidad y modulación en anillo), GSAP y anime.js (animan con su propio reloj, y acá todo se mueve cuadro a cuadro con el emulador), Popmotion (los resortes son diez líneas) y [wLipSync](https://github.com/mrxz/wLipSync) (labios con WebAssembly: Tuerca tiene una boca de 4 píxeles).

Fuentes de la mente de los tres: ["Eyes Alive"](https://www.cis.upenn.edu/~badler/papers/EyesAlive.pdf) (Lee, Badler y Badler, 2002); [los parpadeos en reposo, conversando y leyendo](https://pubmed.ncbi.nlm.nih.gov/9399231/) (Bentivoglio y otros, 1997); [los parpadeos que acompañan a la mirada](https://researchconnect.stonybrook.edu/en/publications/not-looking-while-leaping-the-linkage-of-blinking-and-saccadic-ga/) (Evinger y otros, 1994); [quien escucha mira más a quien habla](https://pmc.ncbi.nlm.nih.gov/articles/PMC4550266); [el parpadeo en cada cambio de mirada, en animación](https://animationapprentice.blogspot.com/2020/09/do-animated-characters-need-to-blink.html); [*The Animator's Survival Kit*](https://en.wikipedia.org/wiki/The_Animator%27s_Survival_Kit); [Ed Hooks, *Acting for Animators*](https://magazine.artstation.com/2020/01/acting-for-animators-with-ed-hooks/); [Ken Perlin, Improv](https://mrl.cs.nyu.edu/~perlin/improv-paper); [Murray y Arnott, la emoción en la voz sintética](https://discovery.dundee.ac.uk/en/publications/toward-the-simulation-of-emotion-in-synthetic-speech-a-review-of-/); [la voz de los Daleks](https://ccrma.stanford.edu/courses/tu/cm2008/topics/modulation_synthesis/examples/mantra.shtml); [Ben Burtt y las voces de R2-D2 y WALL-E](https://en.wikipedia.org/wiki/Ben_Burtt); [los ojos de WALL-E](https://en.wikipedia.org/wiki/WALL-E_(character)); [*R.U.R.*](https://en.wikipedia.org/wiki/R.U.R.); [Marvin y las "personalidades genuinas"](https://en.wikipedia.org/wiki/Marvin_the_Paranoid_Android); ["Runaround" de Asimov](https://en.wikipedia.org/wiki/Runaround_(story)); [las pausas de Pinter](https://en.wikipedia.org/wiki/Characteristics_of_Harold_Pinter%27s_work); [Stanislavski: objetivo y superobjetivo](https://www.backstage.com/magazine/article/the-stanislavsky-acting-technique-65716/); [las reglas de Pixar](https://www.nyfa.edu/student-resources/pixars-rules-for-great-storytelling/); [el callback y la regla de tres](https://www.backstage.com/magazine/article/callback-comedy-explained-76712/); [kishōtenketsu](https://en.wikipedia.org/wiki/Kish%C5%8Dtenketsu); [las "tomas" de Tex Avery](https://www.cartoonbrew.com/classic/a-thrilling-tour-through-the-history-of-wild-takes-in-animation-243744.html); [las expresiones en *Making Comics* de Scott McCloud](https://en.wikipedia.org/wiki/Making_Comics); [el grotesco criollo de Discépolo](https://en.wikipedia.org/wiki/Armando_Disc%C3%A9polo); [*Hijitus*](https://en.wikipedia.org/wiki/The_Adventures_of_Hijitus); [Les Luthiers](https://en.wikipedia.org/wiki/Les_Luthiers); [Brain, el perro de *Inspector Gadget*](https://inspectorgadget.fandom.com/wiki/Brain_(DiC)); [los duelos de insultos de *Monkey Island*](https://www.gamesradar.com/making-of-monkey-island-insult-sword-fighting).

**La familia de Elvin: la banda** (`src/game/crew.js`). Como Centinela y Nabla no están en todas las salas, hay dos personajes más, y los cinco forman una familia como las de las historias de mafia (se investigó la jerarquía de la mafia, la *omertà*, la economía de los favores de *El Padrino*, *Buenos muchachos*, *Los Soprano*, las palomas mafiosas de *Animaniacs* y el lunfardo del ambiente):

- **La jerarquía.** Arriba, Elvin, el Padrino (no se lo ve nunca). Su segundo es **Nabla**, el más inteligente: da las órdenes, se adelanta a lo que vas a hacer ("Predicción: vas a revisar.") y nunca se equivoca: cuando erra, fue un "Disparo de advertencia.". Debajo, **Centinela**, el capo de la sala: le dice "señor Nabla", le reporta todo y le festeja todo ("¡Brillante, señor! Justo lo que yo iba a sugerir." "No."), y con los de abajo es el que manda (el que obedece arriba y patea abajo). Como en la mafia, para subir alguien tiene que responder por vos: Chaveta le pide a Centinela que lo haga "de la familia" y Nabla lo rechaza.
- **Pico, el loro robótico** (el "campana" del lunfardo: el que vigila y avisa). Vuela por el aire de la sala y se posa arriba de los muebles o en las plataformas, siempre sobre algo dibujado: el loro no es un cuadrado, se posa en la patita, y cada lugar se elige mirando los píxeles de la sala (las patas del medio apoyadas, ninguna metida en el dibujo, para los dos lados que mira). No se posa en los muebles que el agente ya revisó (el juego los borra de la pantalla) y, si lo que tiene abajo desaparece, se espanta y se va volando. Ve lo que está cerca (hasta 120 píxeles) a lo largo de su piso: su plataforma y lo que sigue a la misma altura del otro lado de un hueco (el de un ascensor), si no hay una pared en el medio; si te vuelve a ver pasados 30 segundos de su último aviso, avisa otra vez. Si ve un humano, reacciona en el acto (se le para la cresta, aletea, el "!" y el "¡Intruso! ¡Intruso!" primero en la
fila) y a los 8 cuadros ya sale volando, apurado, al hombro del jefe: persigue el hombro de Centinela (que no para de moverse), se para arriba del hombro dibujado y se mueve con él cuadro a cuadro (si Centinela se da vuelta, salta al otro hombro; si se mueve muchísimo, el loro aletea para no caerse y le pide "¡Quieto, jefe!"); desde ahí le muestra al intruso ("¡Jefe! ¡Allá! ¡Allá!"): Centinela se enoja y lo enfrenta; Nabla activa el "contrato" (un robot sale a cazarlo y el ataque llega antes). Si Centinela no está, vuela hasta la puerta más cercana, sale de escena y a los 15 segundos Centinela aparece teletransportado (una columna de luz que titila, el cuerpo que se arma de a píxeles con una línea de escaneo, un destello en anillo) con el loro en el hombro; si el agente se fue antes, en otra sala Centinela ya lo sabe ("Me contó un pajarito que andás revolviendo muebles."). De premio, Centinela le muestra una galletita con el brazo levantado y el loro se para en la pinza a comérsela a los mordiscos. Si Centinela, con el loro en el hombro, gira (de contento, una vuelta), el loro se agarra fuerte, aletea y se asusta, pero aguanta; si sigue girando (de risa, o una vuelta tras otra), se marea (un "@" arriba de la cabeza: "¡Uy, uy, uy! ¡Todo gira!") y se escapa: sale volando de la pantalla, se posa en otro lugar de la sala lejos del jefe o, si está Tuerca (más si Pico ya se pasó de su lado), se refugia en su cabeza ("¡Tuerca! ¡Escondeme!"; Tuerca lo consuela: "Tranqui, Pico. Acá no gira nada.") y se queda ahí aunque el jefe lo mire, hasta que se le pasa. Si se marea dos veces seguidas, es más probable que se vaya de la sala. Centinela, a veces: "¡Volvé, Pico! ¡Era un festejo!". Si Centinela está furioso y el loro está en su hombro o cerca, se la agarra con él ("¡Fuera de mi hombro, plumero!"): lo saca de un manotazo, el loro sale dando vueltas, pierde plumas y queda asustado y después triste un buen rato (la cabeza gacha, no canta: "Snif... Nadie me quiere."), y le baja la lealtad (ver "La pandilla"): cuando ya duda deja de buchonear al agente ("Yo no vi nada."); cuando se pasa de su lado ("¡Me paso a tu lado!"), si no lo vigila ningún jefe, lo saluda, vuela al mueble que tiene una pieza o una clave (el más cercano al agente) y se para arriba gritando "¡Acá! ¡Acá!", le avisa si hay un robot cerca, y si está Tuerca se le para arriba de la cabeza (al lado de la antena) y anda con él: Tuerca es chiquito y cabezón, y su hombro (2 píxeles, con la cabeza justo encima) no le da lugar a las patas. Si ve una bañera, se baña: se mete hasta la panza (la bañera le tapa lo de abajo), chapotea con las alas, salpica, hace olas y después sale al borde a sacudirse las plumas (mientras se baña no ve nada). Canta (cinco cantos de pájaro hechos con ZzFX: un trino de canario, el "piropo" de dos tonos, una melodía silbada con portamento, su canto y el silbido, abriendo el pico al ritmo y con notas que le salen), dice pocas palabras ("¡Galletita!", "¡Lorito lindo!") y repite todo, también lo que no tiene que repetir: si Tuerca te dio una pista, puede gritar "¡Pieza! ¡Pieza!" delante del jefe. Tiene todas las emociones (la cresta arriba con la sorpresa y el enojo, aplastada con miedo o tristeza; la pupila que late cuando se excita, como la de los loros de verdad; las plumas erizadas con miedo; baila de contento) y se distrae: cada tanto come (picotea, caen migas) y duerme (inflado, con las "Z"); mientras come o duerme no ve nada, y si el agente se lleva algo, Centinela lo reta ("¡Pico! ¡Dejá de comer y vigilá!").
- **Chaveta, el diablito chupamedias** (el "botón" del lunfardo: el que buchonea). Chiquito como Tuerca, pero un diablito (sin cuernos ni tridente): rojo con la panza más clara, orejas en punta, barbita, ojos amarillos con la pupila finita de gato, cejas de malo, una sonrisa con dientes, pezuñas y una cola con punta de flecha que se mueve como un látigo. Es muy histriónico: corre con los brazos arriba, hace reverencias de teatro, festeja saltando, se desmaya del disgusto y se ríe malvado a carcajadas ("¡Muajajajá!", con un "je-je-je" de diablito, los puños arriba, saltitos, la cola a los latigazos y un "JAJA" de historieta arriba de la cabeza) cuando trama algo, cuando buchoneó, cuando retan a Tuerca y cuando el agente se muere. Se esconde detrás de los muebles y se frota las manos; sólo ve lo que está en su plataforma. Si el agente llega a ella, sale de golpe ("¡Ajá! ¡Sorpresa!", con un "boing") y corre a buchonearlo; si no hay jefe en la sala, corre a la terminal más cercana a la que puede llegar, teclea (la pantalla titila con un "!" y salen ondas de llamada), suena el timbre y llama a Centinela ("¡Central! ¡Código rojo! ¡Manden a Centinela!"): a los 10 segundos Centinela aparece teletransportado al lado de la terminal y Chaveta le cuenta todo; si ve a Tuerca ayudándolo, buchonea a Tuerca ("¡Yo sé quién es el buchón! ¡Es Tuerca!"); si falta algo en un mueble de su plataforma, va a avisar con el nombre del mueble. Les hace favores a los jefes (vigilar un mueble con los brazos cruzados, seguir al agente) y los adula ("¡Qué ojo tan brillante tiene hoy!" "Adulación detectada."); si lo felicitan, festeja a lo grande; si lo despachan, se desmaya del disgusto. Es el "profesional del chupamedias" de los dibujitos y el que quiere ser hombre de la familia de las películas.
- **La barra de Bulón** (`src/game/barra.js`; el dibujo, en `src/game/devil-art.js`): cinco diablitos con el cuerpo de
  Chaveta, cada uno con su color de piel, su sombrero y su cara, que a veces andan todos juntos y a veces de a uno, de a
  dos o de a tres:
  - **Bulón**, el cabecilla: violeta, de galera, con bigote y barbita. Tranquilo y solemne, se mueve poco y despacio (el
    estatus alto del teatro de improvisación de Keith Johnstone), las manos en la cintura; da las órdenes y no hace el
    trabajo sucio ("¡Barra! Uno que le avise al jefe; el resto, a rodearlo.").
  - **Clavija**, la estratega (la mujer de la barra, con la voz de mujer de Windows, Sabina): rosa, con moño, pestañas
    largas, rubor, labios pintados, un lunar, aros y vestido; una ceja levantada y la cadera que se mueve al caminar. Sobradora ("Bravo. Brillante."), dice apartes para el público como en el teatro ("Algún
    día la que manda voy a ser yo.") y le discute el mando a Bulón; si Bulón quedó mal (lo golpearon, lo callaron a
    gritos), se queda con el mando ("Bulón, ya no mandás vos.").
  - **Remache**, el pesado: naranja, de gorra con visera, los dientes apretados y los brazos cruzados. Calentón, el más
    leal a la familia; si el agente se le viene encima, no retrocede ("¡Vení si te animás!"). Es enemigo íntimo de Pico.
  - **Tornillo**, el payaso: verde, con un gorrito con hélice (que gira cuando se mueve o está contento) y una sonrisa de
    oreja a oreja. Saltarín; hace chistes ("¿Por qué el jefe no se ríe? ¡Le faltan tornillos!"), se ríe de las
    desgracias de los otros, juega al rango (salta por arriba de los otros, que agachan la cabeza) y se sube a la
    cabeza de los otros para mirar más lejos.
  - **Perno**, el seguidor: celeste, de bombín, con las cejas preocupadas. Tímido, tartamudo y miedoso (solo, primero se
    esconde); le da la razón al que manda ("¡Eso! ¡Lo que dijo él!"), le copia la risa y es al que mandan a buchonear.

  **De guardia, separados y escondidos.** Aparecen cada uno en su puesto, lejos de los otros, escondidos detrás de un
  mueble (se asoman cada tanto; el que no tiene un mueble que lo tape, parado de guardia). Pero les dan ganas de charlar
  (más a Tornillo y a Clavija, los más sociables): dejan el puesto, van a buscar a otro y charlan (los chismes de la
  familia, los chistes, el rango, la torre, los coqueteos de Clavija). Charlando están distraídos: no vigilan (sólo te
  ven si los tenés encima). Si Centinela o Nabla los ven charlando, los retan ("¿Qué es esto, un club social? ¡A sus
  puestos!", "Distracción detectada. A sus puestos.") y vuelven corriendo a sus puestos, con un poco menos de lealtad.

  **Cuando te ven se enojan** (el "!", la cara de enojo, el puño), pero enseguida el que manda da la alarma: el más
  obediente corre a avisarle al jefe (o a una terminal, a llamar a Centinela) y todos los demás se ponen a salvo, cada
  uno a su manera: abajo y detrás de Centinela o de Nabla (del otro lado que vos; detrás de Nabla, el triángulo los
  tapa), detrás de un mueble o lejos (nunca escapan pasando al lado tuyo). **La dinámica de sentirse seguros:** cada uno
  tiene su distancia de huida (Perno, el más miedoso, la más grande; Remache, el más guapo, la más chica); a salvo te
  insultan ("¡Ñañañá! ¡No me agarrás!"), y con un jefe al lado se agrandan (la distancia se achica a la mitad: "¡Ahora
  vas a ver! ¡El jefe te hace pomada!"); si te acercás más que su distancia de huida, se escapan ("¡Mamááá!",
  "¡Patitas, pa' qué te quiero!"). Pasado un rato sin vos cerca, se calman y vuelven a sus puestos. Si el agente está
  más arriba y no se llega caminando, también saben hacer **la torre**: uno se sube a la cabeza (o al sombrero) del
  otro, que baja un poco la cabeza por el peso y lo sostiene con los brazos, y desde ahí salta a la plataforma de arriba
  (si el de abajo se agacha o lo lastiman, el de arriba se cae).

  **Le hacen bullying a Tuerca** (cuando no está Nabla cerca ni vos al lado): lo rodean, el que lo encabeza lo insulta
  ("¡Correte, enano!"), Tornillo lo imita ("¿Ta-ta-tuerca? ¡Jajaja!"), Remache lo empuja, Clavija larga el chisme ("Dicen
  que Tuerca le pasa datos al intruso..."), Perno se suma para no quedar afuera y el que manda lo aprueba. Tuerca se
  queda duro del miedo, después llora ("Snif... ¿Por qué siempre a mí?"), se esconde un rato y le baja la lealtad a la
  familia (y busca más al agente). Pico, si es amigo de Tuerca, lo defiende ("¡Rraa! ¡Abusadores!"); si no, como buen
  loro, repite los insultos; Centinela, el jefe malo, se ríe ("Je. No llores, Tuerca."). Son cobardes: si te acercás, se
  escapan, y Tuerca te lo agradece ("¡Uf! Se fueron... gracias.").

  **Clavija coquetea con todos y los convence con su belleza:** va hasta él, guiña un ojo, tira un beso (le salen
  corazones) y le dice algo lindo. A los de la barra los pone colorados ("¿Y-yo? ¿Lindo yo?") y la siguen a ella; a
  Centinela lo pone nervioso ("E-ejem... señorita Clavija."): si la iba a castigar, la perdona, y si no, ella le pide que
  rete a Bulón ("Jefe, ¿vio lo mal que manda Bulón?" "¡Bulón! ¡Así no se manda!") y Bulón queda mal (así ella sube para
  sacarle el mando); a Tuerca le saca dónde está el agente ("¡Ay! E-e-el intruso está por allá...") y corre a buchonearlo;
  a Pico ("¡Rraa! ¡Qué linda!") y a Chaveta (se desmaya de amor), también. Con Nabla, casi nunca ("Belleza:
  irrelevante."); si lo convence, le quedan los ojos de corazón ("Error. Error. Hermosa."). Y a vos también te tira
  piropos, desde lejos ("¡Hola, bombón! ¿Te perdiste?").

  Entre ellos: Perno se va pareciendo al que manda (hasta en la lealtad) y le copia la risa; cuando le pegan al que
  manda, Perno se esconde y Clavija lo aprovecha ("Un jefe que se deja pegar no es jefe."). Con Centinela, Bulón presenta
  a la barra ("Jefe, la barra de Bulón, a sus órdenes." "¿La barra de quién?" "De Bulón... por ahora.").
  **Remache y Pico, enemigos íntimos**: se insultan ("¡Loro de cuarta!" "¡Rraa! ¡Remache oxidado!"), Remache lo corre y le
  tira manotazos (si está muy alto, se sube a la cabeza de otro), Pico le roba la gorra y después se la tira de vuelta
  (le cae en la cabeza: "¡Mi gorrita! ¡Al fin!") o se le para arriba de la cabeza ("¡Rraa! ¡Lindo nido!") hasta que
  Remache, a los saltos, se lo saca; se buchonean el uno al otro con Centinela, que reta al buchoneado; y cuando al otro
  lo lastiman, se preocupan y lo disimulan ("¡Plumero! ¿Estás bien? ...Digo, ¡te lo merecés!").
- **Tuerca**, que ayuda al intruso, es para la familia el buchón de verdad: rompe la *omertà* (la ley del silencio, cuya peor falta es hablar con los de afuera). Nabla lo sabe ("Hay un buchón." en la reunión de la familia; "Probabilidad: alta." cuando Chaveta lo acusa).
- **Al empezar la partida** nadie conoce al agente, y el primero que habla es Centinela, tranquilo (ánimo neutro): en la
  primera sala de la partida está siempre (aunque no le toque, y dibujado aparte si la sala no le deja libre el sprite),
  no reacciona a nada antes de presentarse ("Sensores en alerta. Una forma de vida.", "Soy Centinela. Guardo tu
  cara... Listo.") y, hasta que termina, los demás esperan callados: Nabla no dispara ni reprograma, no empieza ninguna
  escena, y lo que dicen al verlo por primera vez ("Humano. No registrado.", la doble toma de Tuerca) queda guardado para
  después, antes que cualquier escena. "Señor Nabla, ese es el intruso del que le informé" sólo sale si Centinela ya lo
  conocía de otra sala.
- **Escenas de la familia:** la reunión ("Reunión." "¡Todos firmes! Habla el señor Nabla."), los favores, el buchón, el ascenso, el besamanos, el campana, el loro que repite y la ley del silencio.

**El amor de Tuerca** (`src/game/amor.js`, otra modificación pedida: Tuerca está enamorado de la chica de la barra, que
al principio lo rechaza y de a poco se enamora; él empieza tímido, le agarra coraje, la defiende, queda como héroe y
después guía a los demás). La chica es Clavija. Cuando los dos están en la misma sala (se cruzan en tres salas por lo
menos), cada 15 a 25 segundos pasa el próximo paso de la historia (una escena con varias versiones, hasta seis por sala):

1. **El flechazo.** La ve, pega un saltito, se le prende la lucecita y se pone colorado ("¿Y-y esa quién es?"); ella ni
   lo registra ("¿Qué mirás, enano?").
2. **El cortejo, tímido.** Cerca de ella mira al piso y cada tanto la espía un momento; si ella lo mira justo, baja la
   vista de golpe, colorado y con una gotita ("¡Ay! ¡No te estaba mirando!"). Le regala una arandela lustrada, una flor
   de cable o un fusible; le recita un poema que no rima; le canta una canción de "bip"; la sigue por la sala y ella se
   le escapa. Ella se ríe de él, pero de a poco le cae bien.
3. **La declaración.** Cuando junta coraje (con cada intento y con lo que le dice el agente) se le declara, después de
   dar mil vueltas y tartamudeando. Ella le dice que no ("Vos sos tuerca y yo clavija. No encajamos."). Se le parte el
   corazón (un corazón que se parte en dos arriba de su cabeza), llora y se esconde detrás de un mueble.
4. **El momento oscuro.** Triste ("Soy una tuerca nomás."); Clavija empieza a dudar por lo bajo.
5. **El rescate.** Nabla le apunta el rayo a Clavija ("Insubordinación detectada.") y Tuerca, el que siempre se
   escondía, corre a ponerse delante ("¡Señor Nabla! ¡A ella no!"): el rayo le da a él, que aguanta chamuscado, y Nabla
   retrocede por primera vez (y deja de castigarlos un rato). O Centinela la quiere castigar y Tuerca le levanta la voz
   por primera vez. Si llega tarde, el rayo le da a ella y él junta más coraje para la próxima. También pasa fuera de la
   escena: si Nabla castiga a Clavija por su cuenta y Tuerca tiene coraje, corre a ponerse delante. Ella le da un beso
   (le dan vueltas corazones alrededor de la cabeza) y queda como héroe: la barra ya no lo molesta y Tuerca va a todas
   las salas en las que está ella.
6. **El sí.** Ahora es ella la que se pone nerviosa y baja la vista; se le declara ella ("Yo también te quiero,
   tontito."), con una versión para cuando él se había declarado antes y otra para cuando nunca se animó. Se ponen de
   novios, festejan, juegan a la mancha y pasean. De novia, Clavija le coquetea sólo a él, y de verdad (no para
   sacarle dónde está el agente).
7. **El líder.** Les habla a todos ("Nabla no nos cuida: nos castiga.") y los guía en fila hasta un mueble que tiene
   algo para el agente (si no queda nada, hasta el agente) y se lo señala; los que lo siguen pierden lealtad a la
   familia, y él sube de rango.

- **El cariño y el coraje.** Dos números: cuánto lo quiere Clavija y cuánto coraje tiene Tuerca. Cada gesto los sube un
  poco, pero sin un gran gesto ella no pasa de "le cae bien" (el cariño llega hasta 0,45). Con 0,4 de coraje (y dos
  gestos por lo menos) se declara; con 0,55, se planta delante de Nabla (o, después del no, a los tres pasos: el coraje
  le sale de la tristeza). El rescate le suma 0,32 de cariño, y con 0,72 ella le dice que sí.
- **Los celos.** Remache, que también suspira por ella, lo mira feo si se le acerca a Clavija, lo corre por la sala y
  lo empuja ("¡Respirá más lejos!"), hasta que Tuerca, con coraje, se le planta ("Me levanto. Siempre me levanto."); de
  novios, Remache lo acepta. Tuerca echa vapor cuando Clavija le coquetea a otro. Clavija se pone celosa si el agente le
  dice que Tuerca habla de otra. Chaveta, el que busca estatus, le tiene envidia al héroe (y se desmaya).
- **La charla.** A Tuerca: "¿Te gusta alguien?" (tímido, sólo lo cuenta si se lo preguntan), "¡Animate a decírselo!",
  "No llores, Tuerca. Ella se lo pierde.", "Demostrale lo valiente que sos."; ya contado, él le pide consejo al agente
  ("¿Qué hago con Clavija?": decile lo que sentís, defendela, regalale algo, olvidate de ella), como el Cyrano que le
  presta las palabras. A Clavija: "¿Qué pensás de Tuerca?" (distinto en cada etapa), "Tuerca está enamorado de vos",
  "Dale una oportunidad"; ya interesada, ella pregunta "¿Tuerca habla de mí?". También Remache y Pico opinan.
- **Los ojitos.** Enamorado: ojos de corazón que laten (rojo y rosa), cachetes colorados y corazones que salen
  flotando. Tímido: el párpado a media asta, la mirada al piso, las miradas cortitas hacia ella y las manos juntas.
  Celoso: entrecerrados y de reojo, las cejas fruncidas y vapor. Con el corazón roto: caídos, cejas tristes y
  lágrimas. Valiente: fijos en lo que enfrenta, la lucecita bien prendida y los brazos firmes. Clavija, cuando todavía
  no lo quiere, pone los ojos en blanco; después lo mira de costado y, de novia, con corazones (como los diablitos que
  ella flecha con su coqueteo).
- **La voz.** Tímido, Tuerca habla bajito, casi soplado, y se traba más que nunca; enamorado, más lento y cantado; con
  el corazón roto, apagado; valiente, firme: sin temblor y sin trabarse (también en el guion: tartamudea al declararse
  y no cuando defiende). Clavija enamorada habla melosa sin la ironía; celosa, filosa.
- **Lo que se leyó** para armar la historia:
  - Las comedias románticas: los siete pasos de Billy Mernit ([StorytellingDB](https://storytellingdb.com/seven-romantic-comedy-beats/))
    y los elementos de siempre: el encuentro, la fricción, el momento oscuro y el gran gesto
    ([Final Draft](https://www.finaldraft.com/blog/the-9-elements-of-all-great-rom-coms)).
  - La commedia dell'arte: el criado enamorado de la criada astuta, que se burla de él
    ([The Met](https://www.metmuseum.org/essays/commedia-dellarte)).
  - Cyrano de Bergerac, el que le presta las palabras al enamorado
    ([SparkNotes](https://www.sparknotes.com/lit/cyrano/summary/), [Wikipedia](https://en.wikipedia.org/wiki/Cyrano_de_Bergerac_(play))).
  - El estatus de Keith Johnstone ("Impro"): la escena se vuelve interesante cuando el estatus cambia
    ([resumen](https://jamesclear.com/book-summaries/impro)).
  - El héroe a pesar suyo y la negativa a la llamada ([Wikipedia](https://en.wikipedia.org/wiki/Reluctant_hero),
    [ChangingMinds](https://changingminds.org/disciplines/storytelling/plots/hero_journey/refusal_call.htm)).
  - La timidez y la mirada: los tímidos miran menos a los ojos ([PMC3526596](https://pmc.ncbi.nlm.nih.gov/articles/PMC3526596/),
    [PMC3673991](https://pmc.ncbi.nlm.nih.gov/articles/PMC3673991/)).
  - Las señales del cortejo: las miradas cortas que se repiten de Monica Moore ([Journal of Sex Research, 2010](https://doi.org/10.1080/00224490903402520)),
    la postura en las citas rápidas ([PMC4839399](https://pmc.ncbi.nlm.nih.gov/articles/PMC4839399/)) y el lenguaje del cuerpo
    ([Psychology Today](https://www.psychologytoday.com/us/blog/cutting-edge-leadership/202010/body-language-cues-that-increase-physical-attraction)).
  - Los celos ante un rival ([Buss, 2004](https://labs.la.utexas.edu/buss/files/2015/09/human_nature-jealousy-2004-final.pdf);
    [PMC7493204](https://pmc.ncbi.nlm.nih.gov/articles/PMC7493204/)).
- 22 escenas nuevas (50 versiones, 282 renglones) y 182 frases sueltas, todas con voz; el guion es propio. Las pruebas,
  en `tests/amor.test.mjs`.

**En las plataformas móviles y sin trabarse.** Mientras el agente sube o baja en una plataforma móvil, el juego no pasa por el bucle de la sala (el ascensor espera dos cuadros por escalón en su propio bucle): los personajes también viven ahí (`$AD26`, `$AD53`, `$ADBA`, `$ADEA`), una vez por cuadro, y no se quedan quietos. Lo único que trababa el juego era armar la voz de cada frase de golpe (de 3 a 24 ms en un cuadro de 20): ahora el estirado de la voz busca el empalme en dos pasos, los temblores y vibratos usan una tabla de senos, el susurro (una transformada de Fourier por ventana) se arma de a pedazos en los cuadros siguientes (la frase empieza uno o dos cuadros después, siempre igual en cualquier computadora) y las frases que se repiten con la misma voz salen de un caché. Con los cinco personajes en la sala, el peor cuadro bajó de 25,8 a unos 8 ms (en promedio, el emulador solo tarda 1,3 ms por cuadro y con todos, 1,6).

**La pandilla** (`src/game/gang.js`). Sobre la familia de las historias de mafia, la lógica de una pandilla, armada con
lo que se investigó de sociología, psicología y teatro:

- **Los roles.** Las pandillas reales son más sueltas que una pirámide (los roles existen, pero son informales); los que
  aparecen una y otra vez son el jefe que no se ve ("la cabeza de la organización siempre se mantiene oculta": Elvin),
  el lugarteniente que decide los castigos (Nabla), los "soldados" que vigilan a los demás miembros (Centinela), el
  campana que vigila y avisa (Pico), el aspirante que busca estatus haciéndose ver (Chaveta) y el que es demasiado bueno
  para el mal (Tuerca). Adentro, un grupo chico con su cabecilla (la "barra" de la esquina de Whyte): la barra de Bulón,
  con el cabecilla, la estratega, el pesado, el payaso y el seguidor.
- **La lealtad y el miedo.** Cada miembro (Tuerca, Pico, Chaveta y los cinco de la barra) tiene su lealtad a la banda, su
  miedo y su rango. Cada golpe de un jefe le baja mucho la lealtad (el castigo consigue obediencia, no compromiso: French
  y Raven), el rayo de un robot un poco, y ver cómo castigan a otro lo asusta y también la baja un poco; que lo callen a
  gritos o que lo reten, también; un premio (la galletita, que el jefe lo felicite) la sube. Leal, buchonea; si duda, ya no ("Yo no vi nada."); si se pasó de lado, ayuda al agente.
- **Vigilados o no.** Delante de un jefe (Centinela o Nabla despiertos y cerca: con la autoridad al lado se obedece
  mucho más que con la autoridad lejos, Milgram) actúan la lealtad; sin nadie mirando, muestran lo que piensan (el
  escenario y el detrás de escena de Goffman): el que se pasó de lado sólo ayuda al agente cuando no lo vigilan.
- **El desquite.** Un jefe muy enojado se la agarra con el que tenga cerca: Centinela furioso, un manotazo ("¡Fuera de
  acá!"); Nabla muy enojado (se enojó dos veces o más en poco rato), un rayo ("Molestás."). El que recibe se asusta,
  después se pone triste, y le baja la lealtad; los que lo ven se asustan.
- **No colaborar.** Si Centinela ve que uno no colabora (Pico o Chaveta se callan delante de él al ver al agente, Tuerca
  le da una pista), se enoja ("¡Eso no se hace! ¡Le aviso al señor Nabla!"): si Nabla está en la sala, se lo reporta;
  si no, vuela a la terminal más cercana, teclea, suena el timbre ("Señor Nabla, lo necesito. Hay un traidor.") y a los
  10 segundos Nabla llega (se arma de a puntos, con una línea de luz) y le dispara al que no colaboró ("Traición
  detectada."). Si lo ve Nabla, lo castiga él.
- **Cómo responden** (Hirschman: salida, voz y lealtad). Después de un golpe, el leal aguanta ("Sí, jefe... perdón."),
  el que duda protesta por lo bajo si el jefe no lo ve ("No es justo... yo no hice nada.") y el que ya no aguanta se va
  (Pico se va volando de la sala, Chaveta y Tuerca se esconden). Es el "jefe malo" (Bad Boss) de los dibujitos, que a
  fuerza de maltratar a los suyos termina con la traición (Mook-Face Turn).
- **La siesta es una orden.** Con la siesta de la terminal se duermen los que todavía la obedecen: Centinela, Nabla, y
  Chaveta y los diablitos de la barra si son leales (se duermen parados donde están: cierran los ojos, cabecean, mueven
  la cola despacio y les salen "Z"). Los que perdieron la lealtad siguen despiertos, y el menos leal lo dice ("La
  siesta es para los obedientes."). Tuerca y Pico nunca se duermen. (Antes sólo se dormían Centinela y Nabla.)
- **La rebelión** (`src/game/freedom.js`). El que pierde toda la lealtad (a fuerza de golpes, retos y gritos) se rebela
  como el que libera el agente con su tarjeta (ver "Las tarjetas de liberar"): desarma los robots del juego y ataca a
  Nabla. La diferencia es que el liberado, además, ayuda al agente delante de los jefes y no obedece ninguna orden.
- **Callarlos a gritos.** Centinela cuenta la charla de los de abajo (cantar, reírse, los chistes, los insultos, los
  apartes; no los avisos ni las pistas): si uno habló mucho en los últimos 20 segundos, o varios entre todos, y él los
  oye, los calla a gritos ("¡Pico! ¡Cerrá el pico!", "¡Tornillo! ¡Basta de chistes!", "¡Silencio! ¡Esto no es un
  recreo!"). Los que calla bajan la cabeza del susto (y les salen unos puntos suspensivos), quedan tristes y unos 18
  segundos sin charlar, y les baja la lealtad (y el rango: quedaron mal delante de los otros).
- **Saltarles por arriba.** Si el agente les salta por arriba (el salto mortal, desde su piso), Tuerca, Pico y los
  diablitos se agachan para que no los lastime (un movimiento brusco y tenso): bajan la cabeza, metida entre los hombros
  (los pies no se mueven), aprietan los ojos y se tapan con los brazos (Pico se achata). Lo mismo si uno de ellos le
  salta por arriba a otro (el rango de Tornillo, un salto entre plataformas). Cuando pasó, si estaban enojados (o, si
  fue el agente, son leales a la banda: el agente es el enemigo; si fue otro de la banda, si son de los que no se la
  aguantan: Remache, Bulón, Chaveta), le hacen un gesto de enojo, el puño y un "#@$%!" de historieta ("¡Eh! ¡Casi me
  aplastás!", "¡Mi galera! ¡Más respeto!").
- **El rango** (las jerarquías de dominancia de los grupos chicos, Savin-Williams): en la barra manda el de más rango de
  los que están; un golpe o que lo callen a gritos lo bajan, y el que desafía al que manda y ya tiene más rango se queda
  con el mando. El seguidor se va pareciendo al que manda (la conformidad de Asch) y le copia los gestos (el efecto
  camaleón de Chartrand y Bargh).
- **El movimiento** (Laban y el gesto psicológico de Michael Chekhov): cada emoción con su calidad de movimiento
  (agacharse: brusco y tenso; el puño: rápido y fuerte; la tristeza: lenta y pesada, la cabeza gacha; el miedo: rápido,
  temblando) y cada personaje con su gesto (Tuerca se encoge, Chaveta se retuerce las manos, Pico se infla o se achata).

Fuentes de la pandilla: [las pandillas, más sueltas que una pirámide](https://nationalgangcenter.ojp.gov/About/FAQ)
(National Gang Center) y [sus estructuras](https://www.thurrock.gov.uk/gangs-and-gang-crime/gang-structure); [los roles
de una banda en las causas judiciales](https://www.a24.com/policiales/soldados-satelites-y-choferes-asi-operaba-la-carcel-la-banda-el-paisa-n994967)
y [el jefe que nunca se ve](https://www.elsol.com.ar/policiales/el-poder-de-las-mujeres-en-el-mundo-narco-de-mendoza/);
[los códigos de la pandilla](https://www.ojp.gov/ncjrs/virtual-library/abstracts/understand-gang-codes-conduct) y [la ley
del silencio](https://ojp.gov/ncjrs/virtual-library/abstracts/toward-understanding-street-code-silence-exists-among-prolific);
Goffman, [el escenario y el detrás de escena](https://en.wikipedia.org/wiki/Dramaturgy_(sociology)); Milgram, [la
obediencia con la autoridad lejos (por teléfono)](https://www.savemyexams.com/as/psychology/aqa/25/revision-notes/social-influence/obedience/milgrams-situational-variables-affecting-obedience-/);
French y Raven, [las bases del poder](https://en.wikipedia.org/wiki/French_and_Raven%27s_bases_of_power); Hirschman,
[*Salida, voz y lealtad*](https://en.wikipedia.org/wiki/Exit,_Voice,_and_Loyalty); Whyte, [*La sociedad de la esquina*](https://en.wikipedia.org/wiki/Street_Corner_Society);
TV Tropes: [el jefe malo](https://tvtropes.org/pmwiki/pmwiki.php/Main/BadBoss) y [el secuaz con un aplazo en maldad](https://tvtropes.org/pmwiki/pmwiki.php/Main/MinionWithAnFInEvil);
[el análisis del movimiento de Laban](https://en.wikipedia.org/wiki/Laban_movement_analysis); [el gesto psicológico de
Michael Chekhov](https://en.wikipedia.org/wiki/Michael_Chekhov); [el Teatro del Oprimido de Augusto Boal](https://en.wikipedia.org/wiki/Theatre_of_the_Oppressed).
Para la barra: [las jerarquías de dominancia](https://en.wikipedia.org/wiki/Dominance_hierarchy) (y los estudios de Ritch
Savin-Williams sobre los grupos de adolescentes en campamentos); Asch, [la conformidad](https://en.wikipedia.org/wiki/Asch_conformity_experiments);
Chartrand y Bargh, el efecto camaleón ([el espejo en psicología](https://en.wikipedia.org/wiki/Mirroring_(psychology)));
Keith Johnstone, [*Impro* y el estatus](https://en.wikipedia.org/wiki/Keith_Johnstone); [los lazzi de la commedia dell'arte](https://en.wikipedia.org/wiki/Lazzi)
(el rango, la torre, la gorra robada); [el aparte del teatro](https://en.wikipedia.org/wiki/Aside); [los enemigos íntimos](https://en.wikipedia.org/wiki/Frenemy).
Para sentirse seguros: [la distancia de huida de Hediger](https://en.wikipedia.org/wiki/Flight_zone); [el refugio seguro de
Bowlby](https://en.wikipedia.org/wiki/Attachment_theory); [el amortiguador social](https://en.wikipedia.org/wiki/Social_buffering);
[el acoso de los pájaros chicos al halcón](https://en.wikipedia.org/wiki/Mobbing_(animal_behavior)); [el fanfarrón
cobarde (miles gloriosus)](https://en.wikipedia.org/wiki/Miles_gloriosus) y el Capitán de la commedia dell'arte. Para el
bullying: Olweus y los roles de Salmivalli ([el acoso escolar](https://en.wikipedia.org/wiki/School_bullying)). Para el
coqueteo: Cialdini, [la simpatía y el atractivo](https://en.wikipedia.org/wiki/Robert_Cialdini); [el efecto
halo](https://en.wikipedia.org/wiki/Halo_effect); [Colombina](https://en.wikipedia.org/wiki/Columbina). Para la guardia y
la charla: [la necesidad de pertenencia](https://en.wikipedia.org/wiki/Need_to_belong) y [la holgazanería
social](https://en.wikipedia.org/wiki/Social_loafing).

**La memoria de los muebles.** Cada vez que el agente entra a una sala, la familia registra qué tiene cada mueble (el registro de Elvin), y cada uno se acuerda de lo que vio la última vez. Si el agente revisa otra vez un mueble ya revisado, le dicen lo que tenía ("Eso ya lo revisaste. En la heladera había una pieza.", "Registro: heladera. Contenía: pieza."). Si algo desaparece sin que lo vieran (Centinela dormido por la siesta, Tuerca herido, algo en una plataforma que Chaveta no ve), lo descubren después: Centinela se enoja ("¡La pieza de la heladera ya no está! ¿Fuiste vos?"), Nabla lo anota ("Inventario: heladera. Faltante: pieza."), Tuerca festeja por el agente y Chaveta corre a buchonear ("¡Jefe! ¡Se afanaron la pieza de la heladera!"). Un mueble que ya se revisó (el juego lo borra) se juntó y no está más: nadie lo señala ni habla de él como si siguiera ahí (ni "¡Dejá ese inodoro!", ni qué es, ni la pista de Tuerca), aunque lo hubieran pensado antes de que se borrara: lo que iban a decir se olvida, el que lo estaba señalando baja la mano, Tuerca deja de llevar al agente hasta ahí y Pico no se para a gritar "¡Acá!" donde ya no hay nada. Tampoco le muestran al agente el mueble que está revisando en ese momento (ya lo sabe). Lo que tenía, sí, porque es un recuerdo ("En la heladera había una pieza.").

Fuentes de la familia: [la jerarquía de la mafia](https://en.wikipedia.org/wiki/Caporegime) y [el consejero](https://en.wikipedia.org/wiki/Consigliere); [la *omertà*](https://en.wikipedia.org/wiki/Omert%C3%A0); [los favores en la primera escena de *El Padrino*](https://nofilmschool.com/the-godfather-opening-scene); [*Buenos muchachos* según Roger Ebert](https://www.rogerebert.com/reviews/great-movie-goodfellas-1991); [Christopher Moltisanti](https://en.wikipedia.org/wiki/Christopher_Moltisanti) en *Los Soprano*; [los Goodfeathers de *Animaniacs*](https://tvtropes.org/pmwiki/pmwiki.php/Characters/AnimaniacsGoodfeathers); [el chupamedias profesional](https://www.tvtropes.org/pmwiki/pmwiki.php/Main/ProfessionalButtKisser); [Iago, el loro de Jafar](https://en.wikipedia.org/wiki/Iago_(Aladdin)); [el lenguaje del cuerpo de los loros](https://lafeber.com/pet-birds/?p=850) y [la pupila que late](https://en.wikipedia.org/wiki/Eye_pinning); el lunfardo: [buchón](https://billiken.lat/saber-mas/buchon-que-significa-y-de-donde-viene-la-palabra/), [botón y ortiba](https://www.aacademica.org/daniel.miguez/58.pdf) y [campana](https://www.rae.es/dhle/campanear); [*El marginal*](https://en.wikipedia.org/wiki/El_marginal).

Fuentes: [Keith Johnstone, *Impro*](https://en.wikipedia.org/wiki/Keith_Johnstone) y [las transacciones de estatus](https://improwiki.com/en/wiki/status); [commedia dell'arte](https://en.wikipedia.org/wiki/Commedia_dell%27arte) y [sus personajes](https://www.metmuseum.org/essays/commedia-dellarte); [*Arlequín, servidor de dos amos*](https://en.wikipedia.org/wiki/The_Servant_of_Two_Masters); TV Tropes: [The Dragon](https://tvtropes.org/pmwiki/pmwiki.php/Main/TheDragon), [Vile Villain, Laughable Lackey](https://tvtropes.org/pmwiki/pmwiki.php/Main/VileVillainLaughableLackey) y [Terrible Trio](https://tvtropes.org/pmwiki/pmwiki.php/Main/TerribleTrio). Juegos y dibujitos de los 80 y 90: [los doce principios de la animación](https://en.wikipedia.org/wiki/Twelve_basic_principles_of_animation); TV Tropes: [Flash of Pain](https://tvtropes.org/pmwiki/pmwiki.php/Main/FlashOfPain), [X-Ray Sparks](https://tvtropes.org/pmwiki/pmwiki.php/Main/XRaySparks) y [The Starscream](https://tvtropes.org/pmwiki/pmwiki.php/Main/Starscream); [el "!" de *Metal Gear*](https://en.wikipedia.org/wiki/Metal_Gear_(video_game)); [*The Lexicon of Comicana*](https://en.wikipedia.org/wiki/The_Lexicon_of_Comicana); [los símbolos del manga](https://en.wikipedia.org/wiki/Manga_iconography); los secuaces de los villanos de los 80 ([CGMagazine](https://www.cgmagonline.com/articles/features/portrait-80s-goon-real-villains/), [Bebop y Rocksteady](https://en.wikipedia.org/wiki/Bebop_and_Rocksteady)); [el chiste que se repite del Equipo Rocket](https://bulbapedia.bulbagarden.net/wiki/Blasting_off).

**Las tarjetas de liberar** (`src/game/freedom.js`, `src/game/card-art.js`; modificación pedida, con la banda). Además
de las claves de siesta y de reinicio, en los muebles de la torre hay nueve tarjetas de liberar, una por personaje
(Centinela, Tuerca, Pico, Chaveta, Bulón, Clavija, Remache, Tornillo y Perno), cada una en un mueble vacío de una sala
distinta, al azar en cada partida. Al revisar ese mueble, en vez de "Nothing here." sale el cartel de las claves del
juego con el dibujo de la tarjeta (dibujo propio, con los caracteres del juego: el personaje con lo que lo distingue
y un candado abierto); el juego lo dibuja y espera como con cualquier clave, pero no la suma al contador. Tuerca se
entusiasma ("¡Una tarjeta de liberar! Cargala en una terminal.") y Centinela se enoja ("Esa tarjeta no se toca,
agente."). En una terminal, `LIBERAR` dice qué tarjetas hay y `LIBERAR TUERCA` (o el nombre que sea, o `LIBERAR
TODOS`) la carga: ese personaje queda libre, sin lealtad a Nabla, y lo festeja con chispas y una musiquita cuando está
en la sala. Ya no recibe órdenes (ni la de dormir la siesta), ayuda al agente aunque lo vigilen y lo defiende. Los
liberados, y los que perdieron toda la lealtad por el maltrato, salen a misiones: avisan ("¡Voy a desarmar los
robots!"), van corriendo hasta un robot del juego, lo frenan y lo desarman con chispas y ruido de destornillador.
Mientras lo desarman, le asoman los cables por el cuello y le saltan los tornillos. El robot se parte en la cabeza, el
cuerpo y la pata, cada una con su dibujo: la cabeza salta dando vueltas, el cuerpo queda inclinado y la pata sale para
el otro lado. Quedan en el piso unidas por cables de colores; los que se estiran de más se cortan con chispas y sus
puntas peladas siguen chisporroteando. El robot deja de funcionar: se saca de la lista de robots de la sala, así que
no se mueve, no dispara y no mata. La sala se acuerda al volver, y con el último robot se apaga el zumbido.

Centinela no da un manotazo: pega con todo el cuerpo. Toma envión para atrás con la pinza levantada, se tira encima,
le arranca la cabeza con la pinza, tira para atrás (los cables se estiran y se cortan) y la suelta. Antes, el
manotazo terminaba con el brazo estirado justo cuando el robot se deshacía en papelitos: parecía que lo señalaba y el
robot desaparecía.

Cuando no quedan robots, atacan a Nabla: le tiran tuercas que giran en el aire, Pico lo picotea y Centinela le da su
golpe. Cada golpe lo aturde y le corta lo que estaba haciendo ("Traición.
Anotado."), y con tres se apaga un rato ("Apagando... Volveré."). Si Nabla le apunta al agente, el más cercano le
tira una tuerca rápida y le corta el disparo. Sin la terminal de comandos, las tarjetas se cargan solas al usar
cualquier terminal. Detalles: `reverse-engineering/rooms.md`.

**Línea del tablero del ascensor.** La línea de arriba del tablero parpadeaba: el juego cambia los colores del tablero
en medio de esa línea y el punto del cambio salta de un cuadro a otro. Ahora esos colores se aplican al final de la
línea, en el borde (`src/game/split-fix.js`; ver `reverse-engineering/routines.md`).

Lo que no es un comando se lo pregunta a ELVIN, la computadora central de la fortaleza: una IA opcional que corre en
el servidor local (`tools/serve.mjs` + `tools/terminal-ai.mjs`, SDK oficial `@anthropic-ai/sdk`). La página manda lo
que se escribió y el estado de la partida (sala, robots, claves, piezas, reloj, torre), y Claude Opus 5.5 contesta con
un formato fijo (texto y una acción de la terminal), con esfuerzo bajo para que llegue enseguida y respaldo automático
si el modelo rechaza una consulta. La clave de la API queda en la PC (nunca llega a la página), el servidor sólo
atiende a su propia página y limita las consultas a 20 por minuto. Cada pregunta se cobra en la cuenta de la API de
quien la usa (del orden de un centavo de dólar con Opus 5.5). El encabezado de la terminal dice "CONECTADO A ELVIN" o
"SIN CONEXIÓN CON ELVIN", y las opciones de la página muestran el mismo estado. Para conectarlo:

1. Copiá `.env.example` como `.env` (en la carpeta del juego) y poné tu clave: `ANTHROPIC_API_KEY=tu-clave`
   (`.gitignore` deja ese archivo afuera de cualquier repositorio).
2. `npm start` y entrá a http://127.0.0.1:8065/ (la consola dice si encontró la clave).

Sin conexión (por ejemplo, abriendo `index.html` directo desde el disco) la terminal funciona igual con sus comandos, y
ELVIN explica qué falta.

Corrección en la torre ampliada: la terminal del juego guarda la memoria de color en `$0400-$07FF` mientras está
abierta, justo donde la torre pone la sala nueva que se juega y la copia de sus plataformas; usar una terminal en una
sala nueva la dañaba. Ahora esa copia de colores queda aparte mientras la terminal está abierta (ver
`reverse-engineering/routines.md`, "Terminal de seguridad").

Detalle en `src/game/`, `reverse-engineering/routines.md`, `reverse-engineering/rooms.md` y `reverse-engineering/texts.md`.

**Diferencias conocidas con el hardware:** las lecturas de E/S ocurren al comienzo de cada instrucción y no en su
ciclo (la disposición aleatoria de salas y robots puede no coincidir con un C64 real); el audio del SID es una
aproximación (las continuas del 6581, que hacen audible la voz, siguen a reSID).

## Estado

| Fase | Estado | Detalle |
|---|---|---|
| 1. Análisis del disco | **Completa** | D64 validado, archivos extraídos con hashes, cadena de arranque, entrada verificada con VICE 3.10 (`d64-analysis.md`, `entry-point.md`) |
| 2. Rutinas | Parcial | Muerte y colisiones, caída, reloj y penalidades, motor de voz, textos, inicialización, generador de azar, piezas del rompecabezas, computadora de bolsillo y teléfono (`routines.md`); falta el desensamblado completo clasificado |
| 3-4. Gráficos y salas | Parcial | Juegos de caracteres ubicados (`memory-map.md`); formato de las salas, mapa, ascensor y final (`rooms.md`) |
| 6. Interfaz web | **Jugable** | Canvas sin suavizado, proporción PAL, pantalla completa, pausa, reinicio, RESTORE, sonido con voz digitalizada, controles configurables, gamepad, depuración; probada en Chrome abriendo el archivo |
| 5, 7. Transpilación y validación | Pendiente | |

Incógnitas y pendientes: `reverse-engineering/unknowns.md`.

## Documentación

| Archivo | Contenido |
|---|---|
| `reverse-engineering/d64-analysis.md` | Disco, archivos, origen del crack, cadena de arranque, trucos del crack |
| `reverse-engineering/entry-point.md` | Punto de entrada, arranque sin ROMs, comparación con VICE |
| `reverse-engineering/memory-map.md` | Mapa de memoria (primera pasada) |
| `reverse-engineering/routines.md` | Rutinas: muerte, colisiones, caída, reloj, voz, textos, piezas y teléfono |
| `reverse-engineering/rooms.md` | Salas (formato y tablas), mapa, ascensor, final, física del agente y la torre ampliada |
| `reverse-engineering/texts.md` | Todos los textos y las voces, con la traducción (generado) |
| `reverse-engineering/unknowns.md` | Pendientes, diferencias del emulador y decisiones |
| `reverse-engineering/dumps/` | Volcados de RAM, comparación con VICE, voces grabadas (WAV), instrucciones del disco en texto |

## Estructura

```
index.html, styles.css página web (jQuery + Bootstrap 5 + Canvas)
build/                 app.js y loader.js compilados (npm run build) — no editar
vendor/                jQuery y Bootstrap copiados por el build
original/              D64 original, archivos extraídos, SHA256SUMS.txt
src/main.js            interfaz web
src/loader.js, src/ui/ lo primero que corre en la página: tamaño de la pantalla y rayas de carga
                       (src/graphics/c64-loading.js)
src/data/              imagen de arranque ($38D2), voz en castellano y las 50 salas nuevas (generados)
src/game/              modificaciones opcionales (robots, tiempo, textos, voz, torre ampliada, androide, Tuerca y Nabla), formato de las salas
                       y el botón Orientar piezas
src/machine/           máquina C64, estado completo (guardar/restaurar), arranque desde la imagen y con ROMs
src/cpu/ src/memory/ src/graphics/ src/input/ src/audio/ src/debug/   emulador (6510, bus, VIC-II, CIA, SID)
tools/                 lector de D64, generación de la imagen, verificación con VICE, análisis, voz, textos
tools/rooms/           diseño, validación y capturas de las salas nuevas
tools/android/         frases de Centinela, Tuerca y Nabla, sus voces (síntesis de Windows) y la conversión a 4 bits
tools/lib/voice-clean.mjs   el tratamiento de las voces claras (el de los personajes y el de Elvin)
tools/serve.mjs        servidor local (npm start) y la IA de la terminal (tools/terminal-ai.mjs)
tests/                 pruebas automáticas, guiones de entrada y capturas
_external/             suite de pruebas del 6502 (no forma parte del entregable)
```

## Cómo reproducir

Requisitos: Node 20+, Python 3.9+, y VICE 3.10 para las ROMs y la comparación (se busca en `_external/vice` o en
`../__ANDROID TWO/_external/vice`; ver `tools/vice/paths.mjs`). La voz en castellano necesita Windows con la voz
"Microsoft Raul" (es-MX).

```bash
py -3 tools/d64.py original/impossible-mission.d64 original/files   # directorio, archivos y hashes
node tools/entry.mjs                       # imagen de arranque src/data/entry-image.json (usa las ROMs)
node tools/vice/verify-entry.mjs           # misma secuencia en VICE con la 1541 y comparación de la RAM
node tools/speech-dump.mjs reverse-engineering/dumps/speech      # graba y mide las 8 frases de voz
powershell -File tools/tts-es.ps1 reverse-engineering/dumps/speech-es && node tools/make-speech-es.mjs
node tools/texts-doc.mjs                   # reverse-engineering/texts.md
node tools/pieces-demo.mjs                 # rompecabezas resuelto con el botón (capturas en tests/browser/piezas)
node tools/browser-pieces.mjs              # el botón en la página real (Chrome sin ventana)
npm run rooms                              # diseña y valida las 50 salas nuevas y arma tests/browser/salas
node tools/browser-tower.mjs "file:///.../index.html?autostart" tests/browser/torre   # la torre en la página real
powershell -File tools/android/tts-android.ps1 && node tools/android/make-voice.mjs   # voz del androide (Opus: usa Chrome o Edge)
node tools/browser-android.mjs "file:///.../index.html?autostart" tests/browser/androide   # el androide en la página
node tools/browser-cast.mjs tests/browser/cast   # Tuerca y Nabla en la página (con el servidor local)
node tools/browser-terminal.mjs tests/browser/terminal   # la terminal C64 en la página, con una API simulada
node tools/browser-layout.mjs tests/browser/pagina       # la página en escritorio, notebook, tablet y celular
node tools/browser-loading.mjs tests/browser/carga       # al abrir: tamaño, sólo rayas y arranque al segundo
npm test                                   # 333 pruebas (349 con la prueba de voces, que todavía no está en el repositorio)
```

**Los WAV de las voces** (`reverse-engineering/dumps/android-voice`, `speech-es` y `speech`, 1,1 GB) no están en el
repositorio: están en el zip `voces-wav.zip` del release `voces-wav` de GitHub. Para regenerar las voces sin volver a
sintetizarlas, se descomprime en `reverse-engineering/dumps/`:

```
gh release download voces-wav -p voces-wav.zip && tar -xf voces-wav.zip -C reverse-engineering/dumps
```
