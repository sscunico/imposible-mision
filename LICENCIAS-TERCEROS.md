# Licencias de terceros

Además de jQuery y Bootstrap (que se copian a `vendor/` con sus propios avisos de licencia), la versión web incluye
estas librerías. Las de JavaScript son de licencia MIT (salvo @eshaz/web-worker, que es Apache 2.0): se pueden usar,
copiar y modificar siempre que se mantenga el aviso. libopus (que viene adentro de opus-decoder, compilada a WebAssembly) es de licencia BSD de tres cláusulas.

| Librería | Versión | Para qué se usa | Dónde |
|---|---|---|---|
| [simplex-noise](https://github.com/jwagner/simplex-noise.js) | 4.0.3 | Ruido suave para que los personajes nunca queden duros: respiración, balanceo, micromovimientos de los ojos | dependencia de npm, `src/game/mind.js` |
| [ZzFX](https://github.com/KilledByAPixel/ZzFX) | 1.4.0 | Los bips, barridos de escáner y zumbidos de los personajes | copiada y adaptada en `src/audio/zzfx.js` (sin AudioContext; frecuencia de muestreo y azar como opciones) |
| [opus-decoder](https://github.com/eshaz/wasm-audio-decoders) | 0.7.12 | Decodifica las voces de los personajes (Opus) | dependencia de npm, `src/audio/opus.js` |
| [@wasm-audio-decoders/common](https://github.com/eshaz/wasm-audio-decoders) y [simple-yenc](https://github.com/eshaz/simple-yenc) | 9.0.7 y 1.0.4 | Partes de opus-decoder: arman el WebAssembly que viene adentro del JS | dependencias de opus-decoder |
| [@eshaz/web-worker](https://github.com/eshaz/web-worker) | 1.2.2 | Parte de opus-decoder para decodificar en otro hilo; va en app.js pero el juego no la usa | dependencia de opus-decoder |
| [libopus](https://opus-codec.org/) | la que trae opus-decoder | El decodificador de Opus, compilado a WebAssembly | adentro de opus-decoder |
| [onnxruntime-web](https://github.com/microsoft/onnxruntime) | 1.31.1 | El motor de la voz de Piper de la prueba de voces (todavía no es parte del juego) | dependencia de npm, `build/piper-worker.js` y `vendor/onnxruntime-web/` |

## opus-decoder, @wasm-audio-decoders/common y simple-yenc

Las tres son de Ethan Halsall y de licencia MIT (lo dice el `package.json` de cada una; opus-decoder: "Copyright
2021-2026 Ethan Halsall", en la cabecera de su `dist/opus-decoder.min.js`). simple-yenc trae el texto de la licencia,
que `npm run build` copia a `vendor/licencias/simple-yenc-LICENSE.txt`. opus-decoder y @wasm-audio-decoders/common no
traen el archivo en npm (está en [su repositorio](https://github.com/eshaz/wasm-audio-decoders)); es la licencia MIT de
siempre, con el aviso de opus-decoder:

```
MIT License

Copyright 2021-2026 Ethan Halsall

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## @eshaz/web-worker

Licencia Apache 2.0. El texto, que trae el paquete, lo copia `npm run build` a `vendor/licencias/web-worker-LICENSE.txt`.

## libopus

Licencia BSD de tres cláusulas, de la Xiph.Org Foundation y otros. La licencia pide que este aviso acompañe al programa
cuando se distribuye compilado (acá va adentro de `build/app.js`, en el WebAssembly de opus-decoder). Es el texto de su
archivo [COPYING](https://github.com/xiph/opus/blob/main/COPYING):

```
Copyright 2001-2023 Xiph.Org, Skype Limited, Octasic,
                    Jean-Marc Valin, Timothy B. Terriberry,
                    CSIRO, Gregory Maxwell, Mark Borgerding,
                    Erik de Castro Lopo, Mozilla, Amazon

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:

- Redistributions of source code must retain the above copyright
notice, this list of conditions and the following disclaimer.

- Redistributions in binary form must reproduce the above copyright
notice, this list of conditions and the following disclaimer in the
documentation and/or other materials provided with the distribution.

- Neither the name of Internet Society, IETF or IETF Trust, nor the
names of specific contributors, may be used to endorse or promote
products derived from this software without specific prior written
permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
``AS IS'' AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER
OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO,
PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR
PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF
LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

Opus is subject to the royalty-free patent licenses which are
specified at:

Xiph.Org Foundation:
https://datatracker.ietf.org/ipr/1524/

Microsoft Corporation:
https://datatracker.ietf.org/ipr/1914/

Broadcom Corporation:
https://datatracker.ietf.org/ipr/1526/
```

## onnxruntime-web

El paquete de npm no trae el archivo de la licencia (está en [su repositorio](https://github.com/microsoft/onnxruntime/blob/main/LICENSE)):

```
MIT License

Copyright (c) Microsoft Corporation

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## simplex-noise

```
MIT License

Copyright (c) 2018 Jonas Wagner

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## ZzFX

```
MIT License

Copyright (c) 2019 Frank Force

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
