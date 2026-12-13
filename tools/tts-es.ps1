# Sintetiza las frases de voz en castellano con la voz "Microsoft Raul" (es-MX) de Windows (WinRT, SSML).
# Uso: powershell -File tools/tts-es.ps1 <carpeta_salida>
# Genera frase-1.wav, frase-2.wav, frase-3.wav (PCM 16 bits, la frecuencia que entregue la voz).
param([string]$out = 'reverse-engineering/dumps/speech-es')
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $out | Out-Null
[void][Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
[void][Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, [Type]$t) { $m = $asTask.MakeGenericMethod($t); $task = $m.Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }

$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.DisplayName -like '*Raul*' } | Select-Object -First 1
if (-not $voice) { throw 'no está la voz Microsoft Raul (es-MX)' }
$synth.Voice = $voice

# Frases (texto en castellano rioplatense; la voz es mexicana). Lento y un poco grave: es el villano, Elvin Atombender.
# Antes el tono iba 25 % más bajo y, con el ánimo de la bienvenida, quedaba demasiado grave y se entendía mal; el usuario
# pidió que se escuche mejor y no tan grave: ahora va 5 % más bajo (unos 110 Hz, la voz normal de un hombre).
$pitch = '-5%'
$frases = @{
  '1' = '<prosody pitch="' + $pitch + '" rate="-5%">¡Destrúyanlo, mis robots!</prosody>'
  '2' = '<prosody pitch="' + $pitch + '" rate="-10%">Otro visitante.</prosody>'
  '3' = '<prosody pitch="' + $pitch + '" rate="-5%">Quedate un rato...</prosody><break time="650ms"/><prosody pitch="' + $pitch + '" rate="-5%">¡quedate para siempre!</prosody>'
}
function Save([string]$body, [string]$name) {
  $ssml = '<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="es-MX">' + $body + '</speak>'
  $stream = Await ($synth.SynthesizeSsmlToStreamAsync($ssml)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
  $size = [uint32]$stream.Size
  $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
  [void](Await ($reader.LoadAsync($size)) ([uint32]))
  $bytes = New-Object byte[] $size
  $reader.ReadBytes($bytes)
  [IO.File]::WriteAllBytes((Join-Path $out "$name.wav"), $bytes)
  "$name.wav: $size bytes"
}
foreach ($k in $frases.Keys) { Save $frases[$k] "frase-$k" }

# Bienvenidas de Elvin (tools/elvin-welcome.json): un comienzo (a, en lugar de la frase 2) y un remate (b, en lugar de
# la frase 3) que src/game/speech.js elige al azar en cada partida. Con la misma voz; los "..." son una pausa.
$welcome = Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot 'elvin-welcome.json') | ConvertFrom-Json
function Elvin([string]$text, [string]$rate) {
  $t = [Security.SecurityElement]::Escape($text) -replace '\.\.\.', '...<break time="450ms"/>'
  '<prosody pitch="' + $pitch + '" rate="' + $rate + '">' + $t + '</prosody>'
}
$i = 0; foreach ($t in $welcome.a) { Save (Elvin $t '-10%') "bienvenida-a-$i"; $i++ }
$i = 0; foreach ($t in $welcome.b) { Save (Elvin $t '-5%') "bienvenida-b-$i"; $i++ }
