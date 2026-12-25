; Copyright (c) 2025 Arwan Sihombing. All rights reserved.
; Inno Setup 6 Installer Script -- Arwan Diskless (Production Hardened)
; Uses sc.exe in [Code] Pascal Script (NO unsupported [Services] section).

#ifndef BinDir
  #define BinDir "..\bin"
#endif

#define MyAppName "Arwan Diskless"
#define MyAppVersion "1.0.1"
#define MyAppPublisher "Arwan Sihombing"
#define MyAppCopyright "Copyright (c) 2025 Arwan Sihombing. All rights reserved."
#define MyAppURL "https://github.com/arwansihombing/arwan-diskless"

[Setup]
AppId={{8E3C62E0-4A9A-4D7B-9F72-ARWANDISKLESS01}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppCopyright={#MyAppCopyright}
VersionInfoVersion={#MyAppVersion}.0
VersionInfoCompany={#MyAppPublisher}
VersionInfoProductName={#MyAppName}
VersionInfoProductVersion={#MyAppVersion}
VersionInfoDescription={#MyAppName} Production Installer
VersionInfoCopyright={#MyAppCopyright}
DefaultDirName={autopf}\ArwanDiskless
DefaultGroupName={#MyAppName}
OutputDir=..\dist
OutputBaseFilename=ArwanDiskless-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=admin
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayName={#MyAppName}

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Dirs]
Name: "{commonappdata}\ArwanDiskless\logs"
Name: "{app}\Server"; Check: IsServerMode
Name: "{app}\Server\dashboard"; Check: IsServerMode
Name: "{app}\Agent"; Check: IsClientMode
Name: "C:\ArwanImageMaker"; Check: IsClientMode

[Files]
; --- MODE SERVER SIDE (Tidak menginstal Agent atau Image Maker) ---
Source: "{#BinDir}\arwandiskless-server.exe"; DestDir: "{app}\Server"; Flags: ignoreversion; Check: IsServerMode
Source: "..\config.toml"; DestDir: "{commonappdata}\ArwanDiskless"; Flags: onlyifdoesntexist; Check: IsServerMode
Source: "..\docs\*.md"; DestDir: "{app}\Server\docs"; Flags: ignoreversion; Check: IsServerMode
Source: "..\scripts\install-service.ps1"; DestDir: "{app}\Server\scripts"; Flags: ignoreversion; Check: IsServerMode
Source: "..\scripts\uninstall-service.ps1"; DestDir: "{app}\Server\scripts"; Flags: ignoreversion; Check: IsServerMode
Source: "..\scripts\tpm-maintenance.ps1"; DestDir: "{app}\Server\scripts"; Flags: ignoreversion; Check: IsServerMode
Source: "..\signing\ArwanDiskless-RootCA.cer"; DestDir: "{commonappdata}\ArwanDiskless\certs"; Flags: ignoreversion skipifsourcedoesntexist; Check: IsServerMode

; --- MODE CLIENT SIDE (Agent terpisah dari C:\ArwanImageMaker agar self-uninstall aman) ---
Source: "{#BinDir}\arwandiskless-agent.exe"; DestDir: "{app}\Agent"; Flags: ignoreversion; Check: IsClientMode
Source: "..\config\agent.toml"; DestDir: "{commonappdata}\ArwanDiskless"; Flags: onlyifdoesntexist; Check: IsClientMode
Source: "..\scripts\tpm-maintenance.ps1"; DestDir: "{app}\Agent\scripts"; Flags: ignoreversion; Check: IsClientMode
Source: "..\signing\ArwanDiskless-RootCA.cer"; DestDir: "{commonappdata}\ArwanDiskless\certs"; Flags: ignoreversion skipifsourcedoesntexist; Check: IsClientMode
Source: "{#BinDir}\arwandiskless-imagemaker.exe"; DestDir: "C:\ArwanImageMaker"; Flags: ignoreversion; Check: IsClientMode

[Icons]
Name: "{group}\Arwan Diskless Dashboard"; Filename: "http://localhost:8080"; Check: IsServerMode
Name: "{group}\Arwan Diskless Health Check"; Filename: "http://localhost:8080/api/health"; Check: IsServerMode
Name: "{group}\Arwan Image Maker"; Filename: "C:\ArwanImageMaker\arwandiskless-imagemaker.exe"; Check: IsClientMode
Name: "{group}\Uninstall Arwan Diskless"; Filename: "{uninstallexe}"

[Run]
; --- Firewall Inbound & Outbound kondisional (Server Side saja) ---
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""ArwanDiskless DHCP In"" dir=in action=allow protocol=UDP localport=67,4011"; Flags: runhidden waituntilterminated; Check: IsServerMode
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""ArwanDiskless DHCP Out"" dir=out action=allow protocol=UDP localport=67,4011"; Flags: runhidden waituntilterminated; Check: IsServerMode
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""ArwanDiskless TFTP In"" dir=in action=allow protocol=UDP localport=69"; Flags: runhidden waituntilterminated; Check: IsServerMode
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""ArwanDiskless TFTP Out"" dir=out action=allow protocol=UDP localport=69"; Flags: runhidden waituntilterminated; Check: IsServerMode
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""ArwanDiskless iSCSI In"" dir=in action=allow protocol=TCP localport=3260"; Flags: runhidden waituntilterminated; Check: IsServerMode
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""ArwanDiskless iSCSI Out"" dir=out action=allow protocol=TCP localport=3260"; Flags: runhidden waituntilterminated; Check: IsServerMode
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""ArwanDiskless API Dashboard In"" dir=in action=allow protocol=TCP localport=8080"; Flags: runhidden waituntilterminated; Check: IsServerMode
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""ArwanDiskless API Dashboard Out"" dir=out action=allow protocol=TCP localport=8080"; Flags: runhidden waituntilterminated; Check: IsServerMode

; --- Pasang Root CA internal jika file tersedia ---
Filename: "{sys}\certutil.exe"; Parameters: "-addstore -f ""Root"" ""{commonappdata}\ArwanDiskless\certs\ArwanDiskless-RootCA.cer"""; Flags: runhidden waituntilterminated; Check: HasRootCert

; --- Opsi jalankan Image Maker setelah instalasi Client ---
Filename: "C:\ArwanImageMaker\arwandiskless-imagemaker.exe"; Description: "Jalankan Arwan Image Maker sekarang (self-uninstall aman setelah upload sukses)"; Flags: nowait postinstall skipifsilent; Check: IsClientMode

[UninstallRun]
Filename: "{sys}\sc.exe"; Parameters: "stop ArwanDisklessServer"; Flags: runhidden; RunOnceId: "StopServerSvc"
Filename: "{sys}\sc.exe"; Parameters: "delete ArwanDisklessServer"; Flags: runhidden; RunOnceId: "DelServerSvc"
Filename: "{sys}\sc.exe"; Parameters: "stop ArwanDisklessAgent"; Flags: runhidden; RunOnceId: "StopAgentSvc"
Filename: "{sys}\sc.exe"; Parameters: "delete ArwanDisklessAgent"; Flags: runhidden; RunOnceId: "DelAgentSvc"
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""ArwanDiskless DHCP In"""; Flags: runhidden; RunOnceId: "DelFwDhcpIn"
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""ArwanDiskless DHCP Out"""; Flags: runhidden; RunOnceId: "DelFwDhcpOut"
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""ArwanDiskless TFTP In"""; Flags: runhidden; RunOnceId: "DelFwTftpIn"
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""ArwanDiskless TFTP Out"""; Flags: runhidden; RunOnceId: "DelFwTftpOut"
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""ArwanDiskless iSCSI In"""; Flags: runhidden; RunOnceId: "DelFwIscsiIn"
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""ArwanDiskless iSCSI Out"""; Flags: runhidden; RunOnceId: "DelFwIscsiOut"
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""ArwanDiskless API Dashboard In"""; Flags: runhidden; RunOnceId: "DelFwApiIn"
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""ArwanDiskless API Dashboard Out"""; Flags: runhidden; RunOnceId: "DelFwApiOut"

[Code]
var
  ModePage: TInputOptionWizardPage;

procedure InitializeWizard;
begin
  ModePage := CreateInputOptionPage(wpWelcome,
    'Pilih Mode Instalasi', 'Server Side atau Client Side',
    'Pilih mode instalasi Arwan Diskless:',
    True, False);
  ModePage.Add('Server Side (DHCP, TFTP, iPXE, iSCSI, Dashboard, API, Anti-Cheat Readiness)');
  ModePage.Add('Client Side (Agent + Image Maker, self-uninstall setelah upload)');
  ModePage.Values[0] := True;
end;

function IsServerMode: Boolean;
begin
  Result := ModePage.Values[0];
end;

function IsClientMode: Boolean;
begin
  Result := ModePage.Values[1];
end;

function HasRootCert: Boolean;
begin
  Result := FileExists(ExpandConstant('{commonappdata}\ArwanDiskless\certs\ArwanDiskless-RootCA.cer'));
end;

procedure RunSc(Params: String);
var
  ResultCode: Integer;
begin
  Exec(ExpandConstant('{sys}\sc.exe'), Params, '', SW_HIDE,
       ewWaitUntilTerminated, ResultCode);
end;

procedure ConfigureServerService;
var
  ExePath: String;
begin
  ExePath := ExpandConstant('{app}\Server\arwandiskless-server.exe');
  RunSc('stop ArwanDisklessServer');
  RunSc('delete ArwanDisklessServer');
  RunSc('create ArwanDisklessServer binPath= "\"' + ExePath + '\" --service"' +
        ' start= auto DisplayName= "Arwan Diskless Server" obj= LocalSystem');
  RunSc('description ArwanDisklessServer "Arwan Diskless Production Server Service"');
  RunSc('config ArwanDisklessServer depend= Tcpip/Dhcp/LanmanWorkstation');
  RunSc('failure ArwanDisklessServer reset= 86400 actions= restart/5000/restart/5000/restart/5000');
  RunSc('start ArwanDisklessServer');
end;

procedure ConfigureClientService;
var
  ExePath: String;
begin
  ExePath := ExpandConstant('{app}\Agent\arwandiskless-agent.exe');
  RunSc('stop ArwanDisklessAgent');
  RunSc('delete ArwanDisklessAgent');
  RunSc('create ArwanDisklessAgent binPath= "\"' + ExePath + '\" --service"' +
        ' start= auto DisplayName= "Arwan Diskless Agent" obj= LocalSystem');
  RunSc('description ArwanDisklessAgent "Arwan Diskless Client Agent Service"');
  RunSc('config ArwanDisklessAgent depend= Tcpip/Dhcp');
  RunSc('failure ArwanDisklessAgent reset= 86400 actions= restart/5000/restart/5000/restart/5000');
  RunSc('start ArwanDisklessAgent');
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
  begin
    if IsServerMode then
      ConfigureServerService
    else if IsClientMode then
      ConfigureClientService;
  end;
end;
