; Custom NSIS hooks for RIMU.
;
; Why this exists: an update is started by the version being replaced, and that
; version can still be shutting down when the installer reaches its checks. An
; assisted NSIS installer backs out in that case, and in silent mode nobody
; sees it — the update just never happens. Waiting here removes that race from
; the installer's side, so an in-app update survives whatever the launching
; app did.

!include "nsProcess.nsh"

!macro rmuWaitForAppToClose
  StrCpy $R0 0
  rmuWaitLoop:
    ${nsProcess::FindProcess} "RIMU.exe" $R1
    ${If} $R1 == 0
      Sleep 500
      IntOp $R0 $R0 + 1
      ${If} $R0 < 20
        Goto rmuWaitLoop
      ${EndIf}
      ; Still running after ~10s: ask it to close, then insist.
      ${nsProcess::CloseProcess} "RIMU.exe" $R1
      Sleep 1500
      ${nsProcess::FindProcess} "RIMU.exe" $R1
      ${If} $R1 == 0
        ${nsProcess::KillProcess} "RIMU.exe" $R1
        Sleep 1000
      ${EndIf}
    ${EndIf}
!macroend

!macro customInit
  ; Only on updates: a fresh install has nothing to close, and killing a
  ; running copy during a first install would be a surprise.
  ${If} ${isUpdated}
    !insertmacro rmuWaitForAppToClose
  ${EndIf}
!macroend
