// Antes de cada archivo de pruebas (npm test: node --import ./tests/setup.mjs --test ...): el decodificador de Opus de
// las voces (src/audio/opus.js) listo, como en la página, donde se prepara al cargarla, mucho antes de que alguien
// hable. Sin esto, las partidas de prueba en las que los personajes hablan enseguida dirían sus frases sin voz. Las
// pruebas que escuchan las voces lo esperan también por su cuenta, para poder correrlas solas.
import { opusReady } from '../src/audio/opus.js';

await opusReady;
