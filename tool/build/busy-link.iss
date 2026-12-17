; Busy Link installer (Inno Setup 6). Built on GitHub's Windows machine by .github/workflows/busy-link.yml
#define AppVer GetEnv("BL_VERSION")
[Setup]
AppId={{6E0C2D61-7C4B-4C1E-9B7A-1B2C3D4E5F60}
AppName=Busy Link
AppVersion={#AppVer}
AppPublisher=Busy client app
DefaultDirName={autopf}\Busy Link
DisableProgramGroupPage=yes
OutputDir=..\dist
OutputBaseFilename=BusyLinkSetup
Compression=lzma2/max
SolidCompression=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
WizardStyle=modern
UninstallDisplayName=Busy Link
[Files]
Source: "..\dist\busy-link.exe"; DestDir: "{app}"; Flags: ignoreversion
[Dirs]
Name: "{commonappdata}\BusyLink"; Permissions: users-modify
[Icons]
Name: "{autoprograms}\Busy Link setup"; Filename: "{app}\busy-link.exe"; Parameters: "--setup"
[Run]
; stop an older copy, then the background task: starts with Windows, runs as SYSTEM (no window), syncs every 15 minutes
Filename: "{sys}\schtasks.exe"; Parameters: "/End /TN ""Busy Link"""; Flags: runhidden; StatusMsg: "Stopping the old copy…"
Filename: "{sys}\schtasks.exe"; Parameters: "/Create /F /TN ""Busy Link"" /TR ""\""{app}\busy-link.exe\"" --run"" /SC ONSTART /RU SYSTEM /RL HIGHEST /DELAY 0001:00"; Flags: runhidden; StatusMsg: "Setting Busy Link to start with Windows…"
Filename: "{sys}\schtasks.exe"; Parameters: "/Run /TN ""Busy Link"""; Flags: runhidden
Filename: "{app}\busy-link.exe"; Parameters: "--setup"; Description: "Open Busy Link setup"; Flags: postinstall nowait skipifsilent runhidden
[UninstallRun]
Filename: "{sys}\schtasks.exe"; Parameters: "/End /TN ""Busy Link"""; Flags: runhidden; RunOnceId: "StopTask"
Filename: "{sys}\schtasks.exe"; Parameters: "/Delete /F /TN ""Busy Link"""; Flags: runhidden; RunOnceId: "DelTask"
Filename: "{sys}\taskkill.exe"; Parameters: "/F /IM busy-link.exe"; Flags: runhidden; RunOnceId: "Kill"
