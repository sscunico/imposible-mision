// Genera reverse-engineering/texts.md (textos y voces del juego, original y castellano) a partir de las tablas
// que usa la versión web (src/game/spanish.js y src/data/speech-es.json), para que el documento no se desincronice.
// Uso: node tools/texts-doc.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { ROWS, EXTRA_GLYPHS, ENCODINGS } from '../src/game/spanish.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const speech = JSON.parse(readFileSync(resolve(ROOT, 'src/data/speech-es.json'), 'utf8'));
const phrases = JSON.parse(readFileSync(resolve(ROOT, 'reverse-engineering/dumps/speech/frases.json'), 'utf8'));
const hex = (n, w = 4) => '$' + n.toString(16).toUpperCase().padStart(w, '0');
const show = s => '`' + s.replace(/\{([0-9a-f]{2})\}/gi, '‹$1›').replace(/ /g, '·') + '`';

const groups = [
  ['Terminal de seguridad (24 caracteres por fila, rutina $A001; número de sala en las posiciones 18-19)', a => a >= 0xA011 && a < 0xA0D1],
  ['Terminal con clave (19, $A1DC)', a => a >= 0xA21C && a < 0xA242],
  ['Resumen final (punteros $B96D, largos $B97B, rutina $B844) y récord ($BC42/$BC48)', a => a >= 0xB89A && a < 0xB96D],
  ['Fin de partida (36, $BCEA y $B87E/$B884)', a => a >= 0xBD8F && a < 0xBDD7],
  ['Computadora de bolsillo: panel (22, $801A)', a => a >= 0x3431 && a < 0x3470],
  ['Computadora de bolsillo: teléfono (22, $7BE9 y $7FFE; ‹22›‹23›… son íconos)', a => a >= 0x7C44 && a < 0x7D4C],
  ['Computadora de bolsillo: mensajes (22, $81D7 y $82AB)', a => a >= 0x81FB && a < 0x82AB],
];

const out = [];
out.push('# Textos y voces de Impossible Mission, y traducción al castellano');
out.push('');
out.push('Generado por `node tools/texts-doc.mjs` desde `src/game/spanish.js` y `src/data/speech-es.json`. En las');
out.push('filas, `·` es un espacio y `‹hh›` un código que no es texto (ícono). La traducción es una modificación');
out.push('opcional: no forma parte del juego original.');
out.push('');
out.push('## Cómo dibuja el juego los textos (verificado)');
out.push('');
out.push('- Durante la inicialización ($39AB-$39D4) el juego copia de la ROM de caracteres del C64 las letras A-Z y los');
out.push('  dígitos 0-9 a dos juegos de caracteres propios. Los textos están codificados según el juego de caracteres:');
for (const [k, e] of Object.entries(ENCODINGS)) {
  out.push(`  - **${k}** (${hex(e.charset)}): letras desde ${hex(e.letters, 2)}, dígitos desde ${hex(e.digits, 2)}, espacio ${hex(e.space, 2)}, signos ` +
    Object.entries(e.punct).map(([c, v]) => `\`${c}\` ${hex(v, 2)}`).join(', ') + '.');
}
out.push('- Cada texto es una fila de ancho fijo rellena con espacios, que una rutina copia tal cual a la pantalla');
out.push('  (o, en el resumen final, una cadena con puntero y largo en tablas). No hay fin de cadena.');
out.push('- Inventario por búsqueda en las dos codificaciones: `node tools/text-scan.mjs`.');
out.push('');
out.push('## Traducción');
out.push('');
out.push('- Cada fila se reescribe con el **mismo ancho**; no se tocan código ni tablas. Se respetan las posiciones que el');
out.push('  juego completa al correr (número de terminal, contadores, puntajes).');
out.push('- Letras nuevas sólo en el juego B, en glifos vacíos que el juego nunca escribe, nunca lee como sprite y nunca');
out.push('  muestra (medido con `tools/charset-usage.mjs` y `tools/charset-free.mjs`, con varios mapas y RESTORE): ' +
  EXTRA_GLYPHS.map(([ch, code]) => `${ch} ${hex(code, 2)}`).join(', ') + '.');
out.push('- El juego A no tiene lugar: sus glifos vacíos ($8A-$F5) son el búfer donde la computadora de bolsillo dibuja las');
out.push('  piezas del puzzle. Por eso sus textos están redactados sin tildes ni "¿", con frases que no los necesitan.');
out.push('- Quedan en inglés: las contraseñas del juego (SWORDFISH, ASPARAGUS, ARTICHOKE, CROCODILE, ALLIGATOR, ALBATROSS,');
out.push('  BUTTERFLY, CORMORANT, en $208E), porque son la clave que se arma con las piezas; los récords que trae el disco');
out.push('  (iniciales del crack); y los carteles "Searching" y "Nothing here" de la búsqueda en los muebles, que no son');
out.push('  texto sino gráficos (no aparecen en ninguna de las dos codificaciones). **Pendiente:** redibujarlos.');
out.push('');
for (const [title, inGroup] of groups) {
  out.push(`### ${title}`);
  out.push('');
  out.push('| Dirección | Original | Castellano |');
  out.push('|---|---|---|');
  for (const [enc, addr, en, es] of ROWS.filter(r => inGroup(r[1]))) out.push(`| ${hex(addr)} (${enc}) | ${show(en)} | ${show(es)} |`);
  out.push('');
}
out.push('## Voces');
out.push('');
out.push('El juego habla con el motor de Electronic Speech Systems ($0880): `$BF51` (X = frase) guarda la frase en $BF50,');
out.push('apaga las voces del SID y arranca el timer B del CIA2; cada NMI (cada 101 ciclos, ≈ 9,75 kHz) escribe una muestra');
out.push('de 4 bits en el volumen del SID ($D418). Las frases 4 y 5 se piden sin esperar; las demás detienen el juego hasta');
out.push('que terminan. Duración medida con `tools/speech-dump.mjs`; identificación por el contexto en el código y por la');
out.push('envolvente de cada grabación (no hay reconocimiento de voz disponible: las frases 0, 4 y 6 no se identificaron).');
out.push('');
out.push('| Frase | Dónde se pide | Duración | Contenido | Castellano |');
out.push('|---|---|---|---|---|');
const where = { 0: '$B870, al terminar con tiempo (victoria)', 1: '$8BCA, al cambiar la hora del reloj', 2: '$39F6, al empezar', 3: '$3A01, al empezar',
  4: '$AB25 (asincrónica)', 5: '$8409, fin del tiempo (asincrónica)', 6: '(nadie la pide)', 7: '$9607, muerte por caída' };
const content = { 0: 'corta, sin identificar', 1: '"Destroy him, my robots!" (6 sílabas)', 2: '"Another visitor."', 3: '"Stay a while... stay forever!"',
  4: 'dos ráfagas separadas, sin identificar', 5: 'risa (7 golpes regulares)', 6: 'corta, sin identificar', 7: 'grito de la caída' };
for (const p of phrases) {
  const es = speech.phrases[p.phrase];
  out.push(`| ${p.phrase} | ${where[p.phrase]} | ${p.seconds.toFixed(2)} s | ${content[p.phrase]} | ${es ? '"' + es.es + '"' : '— (sin palabras o sin identificar)'} |`);
}
out.push('');
out.push('La voz en castellano se sintetizó con la voz "Microsoft Raul" (es-MX) de Windows (`tools/tts-es.ps1`, con el tono');
out.push('apenas más bajo que el de esa voz: -5 %) y suena mientras corre la frase original (`src/game/speech.js`), ajustada a la');
out.push('duración de cada frase: la memoria y los tiempos del juego no cambian. `tools/make-speech-es.mjs` la guarda de dos');
out.push('formas. Con las voces claras (la opción `voiceHD`, prendida de entrada): a 16 kHz, con el mismo tratamiento que las');
out.push('voces de los personajes (`tools/lib/voice-clean.mjs`: sin el retumbe grave, más presencia donde están las');
out.push('consonantes, comprimida y al mismo volumen) y en ADPCM de 4 bits; sale por el canal de voz aparte del SID');
out.push('(`voiceHook`, al medio) y el volumen del SID queda en 8. Como en el C64: a 4 bits y 8 kHz, por el volumen del mismo');
out.push('modelo del SID 6581. Grabaciones para escuchar: `reverse-engineering/dumps/speech/inicio-original.wav` y');
out.push('`reverse-engineering/dumps/speech-es/inicio-castellano.wav` (los primeros 8 segundos de la partida, con las voces');
out.push('claras).');
out.push('');
if (speech.welcome) {
  out.push('### Bienvenida de Elvin (cambia en cada partida)');
  out.push('');
  out.push('Con la voz en castellano, las frases 2 y 3 no dicen siempre lo mismo: en cada partida `src/game/speech.js` elige un');
  out.push('comienzo (en lugar de la frase 2) y un remate (en lugar de la frase 3), sin repetir los últimos, y un ánimo (tranquilo,');
  out.push('amenazante, en un susurro, a los gritos, burlón, riéndose, encantado, enojado o aburrido) con un tono de 0,98 a 1,10');
  out.push('(`TONE`). Siempre entra en el tiempo de la frase original y sale como subtítulo. Textos: `tools/elvin-welcome.json`');
  out.push('(son de esta versión, salvo los primeros, que son la traducción de las frases 2 y 3).');
  out.push('');
  out.push('Pedido: "que la voz de ELVIN del principio se escuche mejor, no tan grave". Antes la síntesis iba un 25 % más grave,');
  out.push('el ánimo le cambiaba el tono entero (y con el tono cambian los formantes, como una cinta más lenta), el tono de cada');
  out.push('partida iba de 0,90 a 1,10 y todo salía a 4 bits y 8 kHz: se oía apagada y muy grave. Ahora la síntesis va un 5 %');
  out.push('abajo, el ánimo cambia el tono la mitad (`MOOD_PITCH`, `elvinPitch`), el tono de cada partida va de 0,98 a 1,10 y,');
  out.push('con las voces claras, sale a 16 kHz y más fuerte (1,25 veces en el canal de voz, `HD_GAIN`; si el promedio de la voz');
  out.push('pasa de 0,22, como a los gritos, se baja: `HD_MAX_RMS`). Medida, la voz pasó de 92 a 105 Hz en promedio, y la');
  out.push('grabación del comienzo, de 99 a 110 Hz y casi al doble de volumen.');
  out.push('');
  out.push('El ánimo se aplica con las funciones de la voz de Centinela (`shiftVoice` y `stretch`, `src/game/android-mood.js`), que');
  out.push('devuelven muestras de -1 a 1. Como en el C64, el motor del juego pone 16 niveles en el volumen del SID (`$D418`), así');
  out.push('que recién al final se pasan a 0-15 (`7,5 + 7,5 × muestra`). Antes se copiaban tal cual: casi todo quedaba en 0 y la');
  out.push('bienvenida no se oía (sólo un golpe al principio de cada frase). Además (en los dos modos), si lo más fuerte de las');
  out.push('dos partes (el percentil 99) queda por debajo de 0,55 (`LOUD`; pasa con el susurro), se suben juntas hasta 3 veces');
  out.push('(`MAX_BOOST`) para que se distinga.');
  out.push('');
  out.push('| Comienzos (frase 2) | Remates (frase 3) |');
  out.push('|---|---|');
  const n = Math.max(speech.welcome.a.length, speech.welcome.b.length);
  for (let i = 0; i < n; i++) out.push(`| ${speech.welcome.a[i] ? '"' + speech.welcome.a[i].es + '"' : ''} | ${speech.welcome.b[i] ? '"' + speech.welcome.b[i].es + '"' : ''} |`);
  out.push('');
}
writeFileSync(resolve(ROOT, 'reverse-engineering/texts.md'), out.join('\n'));
console.log('-> reverse-engineering/texts.md');
