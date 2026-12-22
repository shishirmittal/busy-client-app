; Busy Link installer (Inno Setup 6). Built on GitHub's Windows machine by .github/workflows/busy-link.yml
; busy-link.exe = the background copy (Windows task "Busy Link", runs as SYSTEM, also serves the Busy Link screen)
; BusyLink.exe   = the Busy Link window + the coloured dot by the clock (starts when anyone signs in to Windows)
#define AppVer GetEnv("BL_VERSION")
[Setup]
AppId={{6E0C2D61-7C4B-4C1E-9B7A-1B2C3D4E5F60}
AppName=Busy Link
AppVersion={#AppVer}
AppPublisher=Busy client app
DefaultDirName={autopf}\Busy Link
DisableProgramGroupPage=yes
OutputDir=..\dist
OutputBaseFilename=BusyLinkSetup-{#AppVer}
SetupIconFile=..\tray\busylink.ico
UninstallDisplayIcon={app}\BusyLink.exe
Compression=lzma2/max
SolidCompression=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
WizardStyle=modern
UninstallDisplayName=Busy Link
[Files]
Source: "..\dist\busy-link.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\writer\busy-write.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\dist\writer\busy-write.exe.config"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "..\dist\tray\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs
[Dirs]
Name: "{commonappdata}\BusyLink"; Permissions: users-modify
[Icons]
Name: "{autoprograms}\Busy Link"; Filename: "{app}\BusyLink.exe"; Parameters: "--open"
Name: "{autodesktop}\Busy Link"; Filename: "{app}\BusyLink.exe"; Parameters: "--open"
Name: "{commonstartup}\Busy Link"; Filename: "{app}\BusyLink.exe"
[InstallDelete]
Type: files; Name: "{autoprograms}\Busy Link setup.lnk"
[Run]
; the background task: starts with Windows, runs as SYSTEM (no window), copies every 15 minutes
Filename: "{sys}\schtasks.exe"; Parameters: "/Create /F /TN ""Busy Link"" /TR ""\""{app}\busy-link.exe\"" --run"" /SC ONSTART /RU SYSTEM /RL HIGHEST /DELAY 0001:00"; Flags: runhidden; StatusMsg: "Setting Busy Link to start with Windows…"
Filename: "{sys}\schtasks.exe"; Parameters: "/Run /TN ""Busy Link"""; Flags: runhidden
Filename: "{app}\BusyLink.exe"; Parameters: "--open"; Description: "Open Busy Link"; Flags: postinstall nowait skipifsilent runasoriginaluser
[UninstallRun]
Filename: "{sys}\schtasks.exe"; Parameters: "/End /TN ""Busy Link"""; Flags: runhidden; RunOnceId: "StopTask"
Filename: "{sys}\schtasks.exe"; Parameters: "/Delete /F /TN ""Busy Link"""; Flags: runhidden; RunOnceId: "DelTask"
Filename: "{sys}\taskkill.exe"; Parameters: "/F /IM busy-link.exe"; Flags: runhidden; RunOnceId: "Kill"
Filename: "{sys}\taskkill.exe"; Parameters: "/F /IM BusyLink.exe"; Flags: runhidden; RunOnceId: "KillTray"
[Code]
// close the old copies first, so their files can be replaced
function PrepareToInstall(var NeedsRestart: Boolean): String;
var R: Integer;
begin
  Exec(ExpandConstant('{sys}\schtasks.exe'), '/End /TN "Busy Link"', '', SW_HIDE, ewWaitUntilTerminated, R);
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM busy-link.exe', '', SW_HIDE, ewWaitUntilTerminated, R);
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM BusyLink.exe', '', SW_HIDE, ewWaitUntilTerminated, R);
  Result := '';
end;
