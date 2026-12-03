using System;
using System.Collections.Generic;
using System.IO;

// This preview reads a small INI-like format; it is not a BitchX script parser.
internal sealed class PreviewConfig
{
    internal sealed class Server
    {
        public string Name, Host = "";
        public int Port = 6697;
        public bool Tls = true;
        public Server(string name) { Name = name; }
    }
    public string Nick = "you", DefaultServer = "libera", Title = "BitchX Next - Offline Windows Preview";
    public bool Timestamps = true;
    public int HistoryLimit = 100, ScrollbackLimit = 1000;
    public ConsoleColor HeaderColor = ConsoleColor.DarkBlue, StatusColor = ConsoleColor.Cyan;
    public readonly List<Server> Servers = new List<Server>();
    public readonly List<string> Warnings = new List<string>();
    public static string PathName { get { return Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "bitchx-next.ini"); } }
    public Server FindServer(string name) { return Servers.Find(s => String.Equals(s.Name, name, StringComparison.OrdinalIgnoreCase)); }
    private void Warning(int line, string message) { Warnings.Add("config line " + line + ": " + message); }
    private bool SetBool(string value, out bool result)
    {
        if (String.Equals(value, "on", StringComparison.OrdinalIgnoreCase) || String.Equals(value, "true", StringComparison.OrdinalIgnoreCase)) { result = true; return true; }
        if (String.Equals(value, "off", StringComparison.OrdinalIgnoreCase) || String.Equals(value, "false", StringComparison.OrdinalIgnoreCase)) { result = false; return true; }
        result = false; return false;
    }
    public static PreviewConfig Load()
    {
        PreviewConfig c = new PreviewConfig();
        if (!File.Exists(PathName)) { c.Warnings.Add("Config not found: " + PathName + " (using defaults)"); return c; }
        string[] lines;
        try { lines = File.ReadAllLines(PathName); }
        catch (IOException e) { c.Warnings.Add("Cannot read config: " + e.Message); return c; }
        catch (UnauthorizedAccessException e) { c.Warnings.Add("Cannot read config: " + e.Message); return c; }
        string section = ""; Server server = null;
        for (int i = 0; i < lines.Length; i++)
        {
            string line = lines[i].Trim();
            if (line.Length == 0 || line.StartsWith("#") || line.StartsWith(";")) continue;
            if (line.StartsWith("[") && line.EndsWith("]"))
            {
                section = line.Substring(1, line.Length - 2).Trim(); server = null;
                if (section.StartsWith("server ", StringComparison.OrdinalIgnoreCase))
                {
                    string name = section.Substring(7).Trim();
                    if (name.Length == 0 || name.IndexOf(' ') >= 0 || c.FindServer(name) != null) c.Warning(i + 1, "server names must be unique single words");
                    else { server = new Server(name); c.Servers.Add(server); }
                }
                else if (!section.Equals("client", StringComparison.OrdinalIgnoreCase) && !section.Equals("appearance", StringComparison.OrdinalIgnoreCase)) c.Warning(i + 1, "unknown section [" + section + "]");
                continue;
            }
            int equals = line.IndexOf('=');
            if (equals < 1) { c.Warning(i + 1, "expected key = value"); continue; }
            string key = line.Substring(0, equals).Trim().ToLowerInvariant();
            string value = line.Substring(equals + 1).Trim();
            int n; bool flag; ConsoleColor color;
            if (server != null)
            {
                if (key == "host" && value.Length > 0 && value.IndexOf(' ') < 0) server.Host = value;
                else if (key == "port" && Int32.TryParse(value, out n) && n >= 1 && n <= 65535) server.Port = n;
                else if (key == "tls" && c.SetBool(value, out flag)) server.Tls = flag;
                else c.Warning(i + 1, "unknown or invalid server option " + key);
            }
            else if (section.Equals("client", StringComparison.OrdinalIgnoreCase))
            {
                if (key == "nickname" && value.Length > 0 && value.Length <= 20 && value.IndexOf(' ') < 0) c.Nick = value;
                else if (key == "default_server" && value.Length > 0) c.DefaultServer = value;
                else if (key == "history_limit" && Int32.TryParse(value, out n) && n >= 1 && n <= 10000) c.HistoryLimit = n;
                else if (key == "scrollback_limit" && Int32.TryParse(value, out n) && n >= 10 && n <= 100000) c.ScrollbackLimit = n;
                else c.Warning(i + 1, "unknown or invalid client option " + key);
            }
            else if (section.Equals("appearance", StringComparison.OrdinalIgnoreCase))
            {
                if (key == "timestamps" && c.SetBool(value, out flag)) c.Timestamps = flag;
                else if (key == "title" && value.Length > 0 && value.Length <= 100) c.Title = value;
                else if ((key == "header_color" || key == "status_color") && Enum.TryParse<ConsoleColor>(value, true, out color) && Enum.IsDefined(typeof(ConsoleColor), color))
                { if (key == "header_color") c.HeaderColor = color; else c.StatusColor = color; }
                else c.Warning(i + 1, "unknown or invalid appearance option " + key);
            }
            else c.Warning(i + 1, "option outside a recognized section: " + key);
        }
        foreach (Server s in c.Servers) if (s.Host.Length == 0) c.Warnings.Add("server " + s.Name + " has no host");
        if (c.Servers.Count > 0 && c.FindServer(c.DefaultServer) == null) c.Warnings.Add("default_server does not match a server profile");
        return c;
    }
}
