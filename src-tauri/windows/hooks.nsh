; Beats Windows 11 per-user file association hooks (no admin required)
; Sets Beats.AudioFile DefaultIcon to the dedicated bundled icons\audio-file.ico
; and registers Beats under Windows 11 Settings -> Apps -> Default Apps.

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "Software\Classes\Beats.AudioFile" "" "Beats Audio File"
  WriteRegStr HKCU "Software\Classes\Beats.AudioFile\DefaultIcon" "" '"$INSTDIR\icons\audio-file.ico",0'
  WriteRegStr HKCU "Software\Classes\Beats.AudioFile\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'

  WriteRegStr HKCU "Software\Classes\.mp3\OpenWithProgids" "Beats.AudioFile" ""
  WriteRegStr HKCU "Software\Classes\.flac\OpenWithProgids" "Beats.AudioFile" ""
  WriteRegStr HKCU "Software\Classes\.m4a\OpenWithProgids" "Beats.AudioFile" ""
  WriteRegStr HKCU "Software\Classes\.wav\OpenWithProgids" "Beats.AudioFile" ""
  WriteRegStr HKCU "Software\Classes\.ogg\OpenWithProgids" "Beats.AudioFile" ""
  WriteRegStr HKCU "Software\Classes\.opus\OpenWithProgids" "Beats.AudioFile" ""

  WriteRegStr HKCU "Software\Beats\Capabilities" "ApplicationName" "Beats"
  WriteRegStr HKCU "Software\Beats\Capabilities" "ApplicationDescription" "Offline desktop music player with synced lyrics."
  WriteRegStr HKCU "Software\Beats\Capabilities\FileAssociations" ".mp3" "Beats.AudioFile"
  WriteRegStr HKCU "Software\Beats\Capabilities\FileAssociations" ".flac" "Beats.AudioFile"
  WriteRegStr HKCU "Software\Beats\Capabilities\FileAssociations" ".m4a" "Beats.AudioFile"
  WriteRegStr HKCU "Software\Beats\Capabilities\FileAssociations" ".wav" "Beats.AudioFile"
  WriteRegStr HKCU "Software\Beats\Capabilities\FileAssociations" ".ogg" "Beats.AudioFile"
  WriteRegStr HKCU "Software\Beats\Capabilities\FileAssociations" ".opus" "Beats.AudioFile"
  WriteRegStr HKCU "Software\RegisteredApplications" "Beats" "Software\Beats\Capabilities"

  System::Call 'Shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  DeleteRegValue HKCU "Software\Classes\.mp3\OpenWithProgids" "Beats.AudioFile"
  DeleteRegValue HKCU "Software\Classes\.flac\OpenWithProgids" "Beats.AudioFile"
  DeleteRegValue HKCU "Software\Classes\.m4a\OpenWithProgids" "Beats.AudioFile"
  DeleteRegValue HKCU "Software\Classes\.wav\OpenWithProgids" "Beats.AudioFile"
  DeleteRegValue HKCU "Software\Classes\.ogg\OpenWithProgids" "Beats.AudioFile"
  DeleteRegValue HKCU "Software\Classes\.opus\OpenWithProgids" "Beats.AudioFile"
  DeleteRegKey HKCU "Software\Classes\Beats.AudioFile"
  DeleteRegValue HKCU "Software\RegisteredApplications" "Beats"
  DeleteRegKey HKCU "Software\Beats"

  System::Call 'Shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend
