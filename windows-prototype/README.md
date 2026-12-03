# Native Windows terminal preview

This is an **offline interface prototype** inspired by BitchX. It opens in a
Windows console, does not connect to IRC, and does not yet use the original
BitchX code or scripting engine. It is for exploring the interface before the
native port begins.

Run `BitchXNext.exe` in Windows Terminal, PowerShell, or Command Prompt. Try
`/help`, `/join #lobby`, `/nick name`, `/me waves`, and typing a message.
Use Tab or Shift+Tab to switch windows, Up/Down to recall commands, Page
Up/Down to scroll, `/close` to close a demo window, and `/quit` to exit.

Edit `bitchx-next.ini` beside the executable to set your nickname, default
server profile, timestamp display, colors, window title, and history limits.
Add server profiles using `[server name]` sections. Use `/servers` to list
them, `/server name` to select one, `/config` to find the file and show active
settings, and `/reload` after saving changes. Selection is temporary and
does not connect. The file format is specific to this preview, not the legacy
BitchX configuration or script format. Do not store passwords in this file.
Invalid settings are reported in the status window and retain their defaults.

To build on Windows with .NET Framework 4 installed:

```powershell
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /out:BitchXNext.exe BitchXNext.cs PreviewConfig.cs
```

Run the command from this directory. This framework compiler produces a
native Windows console application running on the installed .NET Framework;
no Linux environment is needed. The eventual C port can use a different build
system and has not been implemented yet.
