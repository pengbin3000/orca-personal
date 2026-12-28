!if "${APP_FILENAME}" != "OrcaPersonal"
  !error "The installer directory must be independent of Orca"
!endif

!include "${__FILEDIR__}\orca-process-check.nsh"

; Validate before electron-builder runs any previous uninstaller or writes application files.
!macro checkPersonalDirectory
  StrCpy $R6 "$LOCALAPPDATA\Programs\OrcaPersonal"
  StrCpy $R8 0
  StrCmp $INSTDIR $R6 0 unsafePersonalPath
  ReadRegStr $R7 HKCU "${INSTALL_REGISTRY_KEY}" "InstallLocation"
  StrCmp $R7 "" personalRegistrationMissing
  StrCmp $R7 $R6 0 unsafePersonalPath
  StrCpy $R8 1
  personalRegistrationMissing:
  ReadRegStr $R7 HKCU "${UNINSTALL_REGISTRY_KEY}" "UninstallString"
  StrCmp $R7 "" +2
  StrCmp $R7 '"$R6\${UNINSTALL_FILENAME}" /currentuser' 0 unsafePersonalPath
  ReadRegStr $R7 HKCU "Software\2b325ec9-0ed1-575f-ad70-e08307aee879" "InstallLocation"
  StrCmp $R7 $R6 unsafePersonalPath
  System::Call 'kernel32::GetFileAttributesW(w "$R6") i.r7'
  IntCmp $7 -1 personalPathOK
  IntOp $R7 $7 & 0x400
  IntCmp $R7 0 +1 unsafePersonalPath unsafePersonalPath
  StrCmp $R8 1 personalPathRegistered
  IfFileExists "$R6\Orca.exe" unsafePersonalPath
  personalPathRegistered:
  IfFileExists "$R6\Uninstall Orca.exe" unsafePersonalPath
  Goto personalPathOK
  unsafePersonalPath:
    MessageBox MB_ICONSTOP|MB_OK "Orca Personal can only install in $R6. Check the existing installation." /SD IDOK
    SetErrorLevel 73
    Quit
  personalPathOK:
!macroend

!macro customInit
  !insertmacro checkPersonalDirectory
!macroend

!macro customUnInit
  !insertmacro checkPersonalDirectory
!macroend

!macro customInstall
  !insertmacro ORCA_REMOVE_INSTALL_LOCK
!macroend

!macro customUnInstall
  !insertmacro ORCA_RELEASE_OWNED_INSTALL_LOCK
!macroend
