// Las voces de los personajes en Opus (src/data/android-voice.json, de tools/android/make-voice.mjs): Opus a 16 kbit/s
// pesa unas 5 veces menos que el ADPCM de 4 bits de antes (64 kbit/s) y sigue llegando a 8 kHz (las "s", las "f").
// Cada grabación son sus paquetes de Opus seguidos, cada uno con su largo adelante (como en Ogg: bytes de 255 que se
// suman hasta uno menor; tools/lib/opus-encode.mjs).
// Las decodifica opus-decoder (libopus compilado a WebAssembly, que viene adentro del JS: anda también abriendo
// index.html desde el disco, y en Node para las pruebas). El WebAssembly se prepara una sola vez y sin esperar
// (opusReady: en la página termina mucho antes de que alguien hable; las pruebas lo esperan); después decodificar es
// inmediato (unos 2 ms por frase).
import { OpusDecoder } from 'opus-decoder';

export const OPUS_RATE = 16000;
// Lo que el codificador corre la voz (lo que mira adelante: 6,5 ms a 16 kHz). Lo dice cada JSON (skip); éste, por
// si no.
export const OPUS_SKIP = 104;

let decoder = null, failure = null, mapping = null;
export const opusReady = (async () => {
  const d = new OpusDecoder({ channels: 1, sampleRate: OPUS_RATE });
  await d.ready;
  mapping = d._common.allocateTypedArray(1, Uint8Array);
  mapping.buf[0] = 0;
  decoder = d;
})().catch(err => { failure = err; });
export const opusAvailable = () => decoder !== null;
export const opusFailure = () => failure;

// Un decodificador como recién hecho, sin esperar: cada grabación empieza de cero, como cuando se codificó (si no, lo
// último de la anterior se cuela en los primeros milisegundos). reset() de opus-decoder arma otro WebAssembly y hay
// que esperarlo; esto rehace sólo el decodificador, con la versión fija de package.json. Si una versión nueva no
// tuviera estas partes, sigue sin reiniciar (la diferencia no se oye: -46 dB).
function restart() {
  const w = decoder._common && decoder._common.wasm;
  if (!w || typeof w.opus_frame_decoder_create !== 'function') return;
  w.opus_frame_decoder_destroy(decoder._decoder);
  w.free(decoder._decoder);
  decoder._decoder = w.opus_frame_decoder_create(decoder._sampleRate, decoder._channels, decoder._streamCount,
    decoder._coupledStreamCount, mapping.ptr, decoder._preSkip, decoder._forceStereo);
}

// Los paquetes de una grabación.
export function opusPackets(bytes) {
  const out = [];
  let i = 0;
  while (i < bytes.length) {
    let n = 0, b;
    do { b = bytes[i++]; n += b; } while (b === 255 && i < bytes.length);
    if (!(n >= 0) || i + n > bytes.length) throw new Error('grabación Opus cortada');
    out.push(bytes.subarray(i, i + n));
    i += n;
  }
  return out;
}

// Las muestras de una grabación (de -1 a 1, a 16 kHz): `samples` muestras, sin lo que el codificador corrió la voz.
export function decodeOpus(bytes, samples, skip = OPUS_SKIP) {
  if (!decoder) throw new Error(failure ? `no se pudo preparar el decodificador de Opus: ${failure.message}` : 'el decodificador de Opus todavía no está listo (await opusReady)');
  restart();
  const x = decoder.decodeFrames(opusPackets(bytes)).channelData[0] || new Float32Array(0);
  const out = new Float32Array(samples);
  const n = Math.max(0, Math.min(samples, x.length - skip));
  for (let i = 0; i < n; i++) { const v = x[skip + i]; out[i] = v > 1 ? 1 : v < -1 ? -1 : v; }
  return out;
}
