# Pauses what plays on Windows, for service/src/media.mjs. Windows PowerShell 5.1, nothing installed. WSL starts it when the listening
# begins, because loading takes most of a second, and it ends when its input does.
#   in   pause     out   ready | paused <how many> of <how many played> | failed
# Only sessions that play are asked, and only to pause: never play, never a toggle. What plays, and in which program, is never read.
# https://learn.microsoft.com/uwp/api/windows.media.control.globalsystemmediatransportcontrolssession
$ErrorActionPreference = 'Stop'
function Say($text) { [Console]::Out.WriteLine($text); [Console]::Out.Flush() }
function Wait-For($operation, [type]$type, [int]$ms) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
  if (-not $task.Wait($ms)) { throw 'too slow' }
  $task.Result
}
function Plays($session) { try { $session.GetPlaybackInfo().PlaybackStatus -eq 'Playing' } catch { $false } }   # its program may just have ended
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $kind = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
  $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
  $manager = Wait-For ($kind::RequestAsync()) $kind 3000
  $null = @($manager.GetSessions()).Count
} catch { Say 'failed'; exit 1 }
Say 'ready'
while ($null -ne ($line = [Console]::In.ReadLine())) {
  if ($line -ne 'pause') { continue }
  try {
    $playing = @($manager.GetSessions() | Where-Object { Plays $_ })
    # All are asked before any is waited for
    $asked = @(foreach ($s in $playing) { try { @{ session = $s; task = $asTask.MakeGenericMethod([bool]).Invoke($null, @($s.TryPauseAsync())) } } catch {} })
    # "True" only says that the program took the request: it counts once it no longer plays
    $clock = [Diagnostics.Stopwatch]::StartNew()
    do {
      $left = @($asked | Where-Object { -not $_.task.IsCompleted -or (Plays $_.session) })
      if ($left.Count) { Start-Sleep -Milliseconds 20 }
    } while ($left.Count -and $clock.ElapsedMilliseconds -lt 800)
    Say "paused $($asked.Count - $left.Count) of $($playing.Count)"
  } catch { Say 'failed' }
}
