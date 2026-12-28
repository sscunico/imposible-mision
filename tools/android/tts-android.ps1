# Sintetiza las frases de Centinela, de Tuerca y de Nabla (tools/android/lines.json) con una voz de Windows para cada uno
# ("speakers": Centinela y Nabla con "Microsoft Raul", Nabla mucho más grave y lento; Tuerca con "Microsoft Sabina", más
# aguda y rápida; las categorías tuerca_* y nabla_* son de ellos y en las escenas cada renglón dice quién habla).
# Centinela: la voz "Microsoft Raul" (es-MX)
# de Windows (WinRT, SSML). Es la misma voz que Elvin en castellano pero sin el tono grave. tools/android/make-voice.mjs
# la limpia (16 kHz, ecualizada, comprimida y nivelada) y la guarda en ADPCM; el timbre de máquina (un eco metálico
# cortito) y el humor de cada frase se agregan en el juego, al decirla (src/game/android-mood.js, METAL).
# Uso: powershell -File tools/android/tts-android.ps1 [carpeta_salida=reverse-engineering/dumps/android-voice]
# Genera un WAV por frase (<categoría>-<n>.wav), por cada frase de las escenas (d-<escena>-<n>-<k>.wav), por cada parte
# de las plantillas (t-<id>-a.wav antes del número, t-<id>-b.wav después, t-<id>-one.wav la frase para 1), por cada
# número del 0 al 99 (n-<n>.wav) y por las formas de los terminados en 1 delante de una palabra femenina (nf-<n>.wav:
# "una", "veintiuna"...) o masculina (nm-<n>.wav: "un", "veintiún"...). De los muebles: el nombre (o-*.wav, sin artículo
# ob-*.wav), para qué sirven (u-<quien>-<mueble>.wav) y sus colores (c-<quien>-<color>-<m|f>.wav).
# Con -keep no borra lo que ya está y sólo sintetiza las grabaciones que faltan (frases nuevas).
param([string]$out = 'reverse-engineering/dumps/android-voice', [switch]$keep)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $out | Out-Null
if (-not $keep) { Get-ChildItem $out -Filter '*.wav' | Remove-Item }
[void][Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
[void][Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, [Type]$t) { $m = $asTask.MakeGenericMethod($t); $task = $m.Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }

$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.DisplayName -like '*Raul*' } | Select-Object -First 1
if (-not $voice) { throw 'no está la voz Microsoft Raul (es-MX)' }
$synth.Voice = $voice
# Cada personaje con su voz de Windows (lines.json, "speakers"): Centinela y Nabla con Raul, Tuerca con Sabina.
function VoiceNamed([string]$name) {
  $v = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.DisplayName -like "*$name*" } | Select-Object -First 1
  if (-not $v) { throw "no está la voz Microsoft $name" }
  $v
}

# Las palabras que la síntesis lee mal (la deletrea): tartamudeos ("J-jefe"), interjecciones sin vocales ("Mmm", "Shh",
# "Psst") y vocales estiradas ("¡Nooo!"). tools/android/speakable.mjs arma la tabla (pron.json: palabra -> SSML) a partir
# de lines.json; el subtítulo no cambia. Con -keep se vuelven a grabar sólo las frases cuya pronunciación cambió: lo que
# ya se grabó con la tabla queda anotado en <carpeta>/pron-made.json.
$pron = New-Object 'System.Collections.Generic.Dictionary[string,string]' ([StringComparer]::Ordinal)
$pronPath = Join-Path $PSScriptRoot 'pron.json'
if (Test-Path $pronPath) { foreach ($p in (Get-Content -Raw -Encoding UTF8 $pronPath | ConvertFrom-Json).words) { $pron[[string]$p[0]] = [string]$p[1] } }
$madePath = Join-Path $out 'pron-made.json'
$made = New-Object 'System.Collections.Generic.Dictionary[string,string]' ([StringComparer]::Ordinal)
if ($keep -and (Test-Path $madePath)) { foreach ($p in (Get-Content -Raw -Encoding UTF8 $madePath | ConvertFrom-Json)) { $made[[string]$p[0]] = [string]$p[1] } }
$script:regrabadas = 0
# El texto para la síntesis (dentro de <prosody>), con la tabla o sin ella ($fixed): las palabras de la tabla se marcan
# antes de escapar el XML y después se ponen en su lugar.
function Body([string]$text, [bool]$fixed) {
  $tokens = New-Object 'System.Collections.Generic.List[string]'
  $marked = [regex]::Replace($text, '\p{L}+(?:-\p{L}+)*', [System.Text.RegularExpressions.MatchEvaluator] {
    param($m)
    if ($fixed -and $pron.ContainsKey($m.Value)) { $tokens.Add($pron[$m.Value]); [string][char]1 + ($tokens.Count - 1) + [char]2 } else { $m.Value }
  })
  $t = [Security.SecurityElement]::Escape($marked)
  $t = [regex]::Replace($t, '\x01(\d+)\x02', [System.Text.RegularExpressions.MatchEvaluator] { param($m) $tokens[[int]$m.Groups[1].Value] })
  # Los puntos suspensivos son una pausa de verdad (las pausas de Pinter: lo que no se dice).
  $t -replace '\.\.\.', '...<break time="350ms"/>'
}

function Say([string]$text, [string]$name, $prosody, [string]$who = 'centinela') {
  $t = Body $text $true
  $plain = Body $text $false
  if ($keep -and (Test-Path (Join-Path $out "$name.wav"))) {
    if ($t -eq $plain -or ($made.ContainsKey($name) -and $made[$name] -eq $t)) { return }
  }
  $want = if ($data.speakers -and $data.speakers.$who) { $data.speakers.$who.voice } else { 'Raul' }
  if ($synth.Voice.DisplayName -notlike "*$want*") { $synth.Voice = VoiceNamed $want }
  if ($t -ne $plain) { $made[$name] = $t; $script:regrabadas++ }
  $ssml ='<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="es-MX"><prosody pitch="' + $prosody.pitch + '" rate="' + $prosody.rate + '">' + $t + '</prosody></speak>'
  $stream = Await ($synth.SynthesizeSsmlToStreamAsync($ssml)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
  $size = [uint32]$stream.Size
  $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
  [void](Await ($reader.LoadAsync($size)) ([uint32]))
  $bytes = New-Object byte[] $size
  $reader.ReadBytes($bytes)
  [IO.File]::WriteAllBytes((Join-Path $out "$name.wav"), $bytes)
}

$data = Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot 'lines.json') | ConvertFrom-Json
# Tono de cada tipo de frase (la risa más aguda y rápida, el enojo más grave, el miedo agudo y apurado).
$default = $data.prosody.default
function ProsodyOf([string]$cat) { $p = $data.prosody.$cat; if ($p) { $p } else { $default } }
$count = 0
# Quién dice cada categoría: las que empiezan con el nombre de un personaje de "speakers" (tuerca_, nabla_, pico_,
# bulon_, clavija_...) son de él; las demás, de Centinela.
$names = @($data.speakers.PSObject.Properties.Name | Where-Object { $_ -ne 'centinela' })
function WhoOf([string]$cat) {
  foreach ($w in $names) { if ($cat -like "$w`_*") { return $w } }
  'centinela'
}
function SpeakerProsody([string]$who) { if ($who -ne 'centinela' -and $data.speakers.$who) { $data.speakers.$who } else { $default } }
foreach ($cat in $data.categories.PSObject.Properties) {
  $i = 0
  $who = WhoOf $cat.Name
  # Las de Tuerca y Nabla sin tono propio van con el de su personaje.
  $p = if ($data.prosody.($cat.Name) -or $who -eq 'centinela') { ProsodyOf $cat.Name } else { SpeakerProsody $who }
  foreach ($line in $cat.Value) { Say $line "$($cat.Name)-$i" $p $who; $i++; $count++ }
}
# Escenas entre los personajes: cada renglón con la voz de quien lo dice (e-<escena>-<j>-<k>.wav).
if ($data.castScenes) {
  foreach ($scene in $data.castScenes.PSObject.Properties) {
    $j = 0
    foreach ($lines in $scene.Value) {
      $k = 0
      foreach ($line in $lines) { Say $line.text "e-$($scene.Name)-$j-$k" (SpeakerProsody $line.who) $line.who; $k++; $count++ }
      $j++
    }
  }
}
foreach ($scene in $data.dialogues.PSObject.Properties) {
  $p = ProsodyOf "d-$($scene.Name)"
  $j = 0
  foreach ($lines in $scene.Value) {
    $k = 0
    foreach ($line in $lines) { Say $line "d-$($scene.Name)-$j-$k" $p; $k++; $count++ }
    $j++
  }
}
foreach ($t in $data.templates) {
  $parts = $t.text -split '\{n\}'
  if ($parts[0].Trim()) { Say $parts[0].Trim() "t-$($t.id)-a" $default }
  if ($parts.Count -gt 1 -and $parts[1].Trim(' ', '.')) { Say $parts[1].Trim() "t-$($t.id)-b" $default }
  if ($t.one) { Say $t.one "t-$($t.id)-one" $default }
  $count++
}
# Los nombres de los muebles (o-<mueble>.wav: "la heladera") y las frases que los llevan, partidas en {obj}
# (ot-<id>-a.wav antes del nombre, ot-<id>-b.wav después).
if ($data.objects) {
  foreach ($o in $data.objects.PSObject.Properties) { Say $o.Value "o-$($o.Name)" $default }
  # Los nombres de los muebles también con la voz de cada personaje que los dice (o-<quien>-<mueble>.wav) y, sin
  # artículo, con la de quien los dice así (ob-<quien>-<mueble>.wav: "Objeto: heladera.").
  $others = @($data.objectTemplates | Where-Object { $_.who -and $_.who -ne 'centinela' -and $_.text -like '*{obj}*' } | ForEach-Object { $_.who } | Select-Object -Unique)
  foreach ($who in $others) {
    foreach ($o in $data.objects.PSObject.Properties) { Say $o.Value "o-$who-$($o.Name)" (SpeakerProsody $who) $who }
  }
  $bareBy = @($data.objectTemplates | Where-Object { $_.text -like '*{nom}*' } | ForEach-Object { if ($_.who) { $_.who } else { 'centinela' } } | Select-Object -Unique)
  foreach ($who in $bareBy) {
    foreach ($o in $data.objectInfo.bare.PSObject.Properties) { Say $o.Value "ob-$who-$($o.Name)" (SpeakerProsody $who) $who }
  }
  foreach ($t in $data.objectTemplates) {
    $who = if ($t.who) { $t.who } else { 'centinela' }
    $p = SpeakerProsody $who
    $parts = $t.text -split '\{obj\}|\{nom\}'
    if ($parts[0].Trim()) { Say $parts[0].Trim() "ot-$($t.id)-a" $p $who }
    if ($parts.Count -gt 1) {
      $after = $parts[1].TrimStart('?', '!', '.', ',', ' ')
      if ($after.Trim(' ', '.')) { Say $after.Trim() "ot-$($t.id)-b" $p $who }
    }
    $count++
  }
}
# Lo que saben de cada mueble: para qué sirve, con la voz de cada uno (u-<quien>-<mueble>.wav), y su color: la frase de
# cada uno con cada color del C64, en masculino y, si cambia, en femenino (c-<quien>-<color>-m.wav, c-<quien>-<color>-f.wav).
if ($data.objectInfo) {
  foreach ($o in $data.objectInfo.uses.PSObject.Properties) {
    foreach ($w in $o.Value.PSObject.Properties) { Say $w.Value "u-$($w.Name)-$($o.Name)" (SpeakerProsody $w.Name) $w.Name; $count++ }
  }
  foreach ($w in $data.objectInfo.colorLines.PSObject.Properties) {
    for ($k = 0; $k -lt $data.objectInfo.colors.Count; $k++) {
      $c = $data.objectInfo.colors[$k]
      Say ($w.Value -replace '\{c\}', $c.m) "c-$($w.Name)-$k-m" (SpeakerProsody $w.Name) $w.Name
      if ($c.f -ne $c.m -and $w.Name -ne 'nabla') { Say ($w.Value -replace '\{c\}', $c.f) "c-$($w.Name)-$k-f" (SpeakerProsody $w.Name) $w.Name }
    }
  }
}
for ($n = 0; $n -le 99; $n++) { Say "$n" "n-$n" $default }
foreach ($w in $data.numberWords.fem.PSObject.Properties) { Say $w.Value "nf-$($w.Name)" $default }
foreach ($w in $data.numberWords.masc.PSObject.Properties) { Say $w.Value "nm-$($w.Name)" $default }
$pairs = @($made.GetEnumerator() | Sort-Object Key | ForEach-Object { ,@($_.Key, $_.Value) })
[IO.File]::WriteAllText($madePath, (ConvertTo-Json -InputObject $pairs -Compress -Depth 3), (New-Object Text.UTF8Encoding $false))
"$count frases, escenas y plantillas, y los números -> $out ($script:regrabadas con la pronunciación arreglada)"
