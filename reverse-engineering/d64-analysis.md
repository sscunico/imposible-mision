# Análisis del disco (D64)

Fuente de verdad: `original/impossible-mission.d64`, copia exacta de `Impossible Mission (USA).D64`
(SHA-256 `1dba6a468e1567a588e17a2cbb9085230fd579351369c0ad3e590bc5156719c6`, 174 848 bytes: 35 pistas, sin bytes
de error). Herramienta: `py -3 tools/d64.py original/impossible-mission.d64 original/files` (lista el directorio,
extrae los archivos y busca datos fuera de los archivos).

## Directorio

Nombre del disco: `ASS PRESENTS:`. Bloques libres según la BAM: 309. **No hay datos fuera de los archivos**
(ningún sector con contenido que no pertenezca a un archivo o al directorio): no hay cargador rápido ni protección
en sectores sueltos.

| Archivo | Bloques | Carga | Bytes | Qué es |
|---|---:|---|---:|---|
| `IMP. MISSION+` | 153 | `$0801-$9F28` | 38 698 | **Juego** (crack de Remember con 5 trucos y arreglo PAL/NTSC), comprimido |
| `IMP. MISSION DOX` | 21 | `$0801-$1C54` | 5 206 | Instrucciones del crack (14 páginas; texto extraído en `dumps/dox-en.txt`) |
| `I.MISSION HI/REM` | 1 | `$CF00-$CF7F` | 130 | Tabla de récords que graba y carga el crack |
| `IMP.MISSION CPIC` | 13 | `$0801-$1479` | 3 195 | Dibujo (no se usa en este trabajo) |
| (DEL vacío) | 0 | — | 0 | Separador |
| `IMP.MISSION CRZY` | 167 | `$0801-$AD82` | 42 372 | Variante del crack (no se usa en este trabajo) |

Hashes de cada archivo extraído: `original/SHA256SUMS.txt`.

## Origen de la versión (según las instrucciones del propio disco, verificadas en parte)

Crack de **Jack Alien y Hok (Remember), 1997**: versión NTSC original de Epyx con arreglos para PAL ("el primer
Impossible Mission 100 % PAL/NTSC"), 5 trucos opcionales y grabación de récords en disco. Original provisto por
Ignorance/Emulators. El arreglo PAL/NTSC se aplica en `$4207-$4230` del menú del crack según `$02A6` (bandera
PAL del KERNAL): copia 7 bytes a `$AB67`, parchea `$8F9B` y `$8F8A/$8F8B` y copia una rutina a `$0340`.

## Cadena de arranque (verificada en el emulador propio con las ROMs reales y en VICE)

1. BASIC: `1993 SYS π*656` (= 2061 = `$080D`).
2. `$080D`: `SEI`, `INC $D030`, apaga la pantalla, copia 256 bytes de `$9D33` a `$0340` y salta ahí: descompresor.
3. Intro del crack (`$1000`): espera ESPACIO (o el fuego del joystick 1) leyendo `$DC01 = $EF` en `$10D8`.
4. Pantalla de título de Epyx: espera lo mismo en `$41C3`. Después mueve el código de voz de `$C080` a `$0880`,
   restaura los vectores del KERNAL (`$FD30` → `$0314`) y aplica el arreglo PAL/NTSC.
5. Menú del crack (`$4255`, usa `GETIN` del KERNAL): `[H]ighscore / [T]rainers`. Con `T` pregunta los 5 trucos
   (S/N) y pone `RTS` en `$BD60` (desactiva la grabación de récords). Luego `[L]oad / [R]eset highscore`.
6. `$3855`: cargador de récords del crack: `LOAD "I.MISSION HI/REM",8,1` hasta 3 intentos; si falla, arma una tabla
   por defecto en `$CF00`. Copia `$90-$FA` a `$CF80`.
7. **`$38D2`: inicialización del juego de Epyx** (pila, página cero `$10-$DA`, sprites, SID, `$01 = $25`).
8. `$39AB-$39D4`: con `$01 = $21` copia de la ROM de caracteres las letras A-Z y los dígitos 0-9 a sus juegos de
   caracteres (`$5B30`/`$4B88` y `$5C00`/`$4C58`). **Es el último uso de una ROM.**
9. `$39D6`: punto desde el que arranca la versión web (ver `entry-point.md`).

## Trucos del crack (pistas que después se verificaron en el código del juego)

| Pregunta | Parche | Verificación propia |
|---|---|---|
| Unlimited time? | `DEC $83B5` (`ADC #$01` → `ADC #$00`), `$83C5 = $A5` (`STA $D3` → `LDA $D3`) | reloj en `$8398`, ver `routines.md` |
| Unlimited snoozes and lift inits? | `$A1CE = $BD` | no verificado |
| Nevermore long searching? | `$98B3-$98B5 = EA A9 00` | no verificado |
| No collision with robots and orbs?? | `$9517-$9519 = EA A9 00` (`LDA $D01E` → `NOP / LDA #$00`) | rutina de colisión `$94FA`, ver `routines.md` |
| Q key to see endsequence? | `$71C6 = $18` | no verificado |
