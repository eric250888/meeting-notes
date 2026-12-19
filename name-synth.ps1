$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
$streamType=[Windows.Media.SpeechSynthesis.SpeechSynthesisStream,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
$syn=[Windows.Media.SpeechSynthesis.SpeechSynthesizer]::new()
$voices=@([Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.Language -eq 'zh-TW' } | Select-Object -First 3)
if(!$voices.Count){ throw 'No zh-TW test voice' }
$factory=([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {$_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetGenericArguments().Count -eq 1} | Select-Object -First 1).MakeGenericMethod($streamType)
$sentences=[System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($env:MEETING_TEST_PHRASE)) | ConvertFrom-Json
foreach($v in $voices){
  $syn.Voice=$v
  foreach($text in $sentences){
    $call=$syn.SynthesizeTextToStreamAsync($text)
    $t=$factory.Invoke($null,@($call))
    $t.Wait()
    $stream=[System.IO.WindowsRuntimeStreamExtensions]::AsStream($t.Result)
    $ms=[System.IO.MemoryStream]::new()
    $stream.CopyTo($ms)
    [Convert]::ToBase64String($ms.ToArray())
    $ms.Dispose()
    $stream.Dispose()
  }
}
$syn.Dispose()

