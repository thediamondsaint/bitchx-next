using System;
using System.Collections.Generic;
using System.Text;

// A deliberately offline Windows console prototype. No IRC connection is made.
internal static class BitchXNext
{
    private sealed class Buffer
    {
        public string Name;
        public List<string> Lines = new List<string>();
        public int Scroll;
        public Buffer(string name) { Name = name; }
    }

    private static readonly List<Buffer> Buffers = new List<Buffer>();
    private static int active;
    private static string input = "";
    private static string nick = "you";
    private static PreviewConfig config;
    private static string selectedServer = "";
    private static readonly List<string> History = new List<string>();
    private static int historyIndex;
    private static string draft = "";
    private static bool running = true;
    private static int lastWidth, lastHeight;

    private static void Add(string text)
    {
        Buffer buffer = Buffers[active];
        buffer.Lines.Add((config.Timestamps ? DateTime.Now.ToString("HH:mm") + " " : "") + text);
        if (buffer.Lines.Count > config.ScrollbackLimit) buffer.Lines.RemoveRange(0, buffer.Lines.Count - config.ScrollbackLimit);
        buffer.Scroll = 0;
    }
    private static void ReloadConfig()
    {
        config = PreviewConfig.Load(); nick = config.Nick; selectedServer = config.DefaultServer;
        Console.Title = config.Title;
        while (History.Count > config.HistoryLimit) History.RemoveAt(0);
        historyIndex = History.Count;
        foreach (Buffer b in Buffers)
        {
            if (b.Lines.Count > config.ScrollbackLimit) b.Lines.RemoveRange(0, b.Lines.Count - config.ScrollbackLimit);
            b.Scroll = Math.Min(b.Scroll, Math.Max(0, b.Lines.Count - 1));
        }
        Add("*** Config loaded: " + PreviewConfig.PathName);
        foreach (string warning in config.Warnings) Add("*** WARNING: " + warning);
    }
    private static void Color(ConsoleColor foreground, ConsoleColor background)
    {
        Console.ForegroundColor = foreground;
        Console.BackgroundColor = background;
    }
    private static string Fit(string text, int width)
    {
        if (width <= 0) return "";
        if (text.Length > width) return text.Substring(0, width);
        return text.PadRight(width);
    }
    private static void WriteRow(int row, string text, ConsoleColor fg, ConsoleColor bg, int width)
    {
        Console.SetCursorPosition(0, row);
        Color(fg, bg);
        Console.Write(Fit(text, width));
    }
    private static void Draw()
    {
        int width = Math.Max(1, Console.WindowWidth - 1);
        int height = Console.WindowHeight;
        if (height < 6 || width < 25)
        {
            Console.ResetColor(); Console.Clear();
            Console.Write("Enlarge the terminal to at least 26 x 6.");
            return;
        }
        lastWidth = Console.WindowWidth; lastHeight = height;
        string tabs = "";
        for (int i = 0; i < Buffers.Count; i++)
            tabs += (i == active ? " [" + (i + 1) + ":" + Buffers[i].Name + "]" : "  " + (i + 1) + ":" + Buffers[i].Name);
        WriteRow(0, " BITCHX NEXT  //  WINDOWS PREVIEW                                      OFFLINE DEMO", ConsoleColor.White, config.HeaderColor, width);
        WriteRow(1, tabs, ConsoleColor.Cyan, ConsoleColor.DarkGray, width);
        WriteRow(2, " " + Buffers[active].Name + "  |  /help for commands  |  Tab switches windows", ConsoleColor.Gray, ConsoleColor.Black, width);
        int visible = height - 5;
        List<string> lines = Buffers[active].Lines;
        int end = Math.Max(0, lines.Count - Buffers[active].Scroll);
        int start = Math.Max(0, end - visible);
        for (int i = 0; i < visible; i++)
        {
            string line = start + i < end ? " " + lines[start + i] : "";
            ConsoleColor fg = line.Contains("***") ? ConsoleColor.DarkCyan : ConsoleColor.Gray;
            WriteRow(i + 3, line, fg, ConsoleColor.Black, width);
        }
        string scroll = Buffers[active].Scroll > 0 ? " | scrollback -" + Buffers[active].Scroll : "";
        WriteRow(height - 2, " OFFLINE | " + selectedServer + " | " + Buffers[active].Name + scroll + " | Tab: windows | PgUp/PgDn: history", ConsoleColor.Black, config.StatusColor, width);
        string prompt = " [" + nick + "] > ";
        int room = Math.Max(1, width - prompt.Length);
        string shown = input.Length > room ? input.Substring(input.Length - room) : input;
        WriteRow(height - 1, prompt + shown, ConsoleColor.White, ConsoleColor.Black, width);
        Console.SetCursorPosition(Math.Min(width - 1, prompt.Length + shown.Length), height - 1);
    }
    private static void Command(string text)
    {
        if (String.IsNullOrWhiteSpace(text)) return;
        string[] parts = text.Split(new char[] { ' ' }, 2, StringSplitOptions.RemoveEmptyEntries);
        string command = parts[0].ToLowerInvariant();
        string argument = parts.Length > 1 ? parts[1].Trim() : "";
        if (command == "/quit") { running = false; return; }
        if (command == "/help")
        {
            Add("*** /join #channel  Open a demo window");
            Add("*** /window N       Switch to window N (or press Tab)");
            Add("*** /nick NAME      Change your local preview nickname");
            Add("*** /me ACTION      Display an action in this window");
            Add("*** /close          Close the current demo window");
            Add("*** /servers        List server profiles (offline)");
            Add("*** /server NAME    Select a profile (offline)");
            Add("*** /config         Show config location and active settings");
            Add("*** /reload         Reload settings and profiles from disk");
            Add("*** /clear          Clear this window");
            Add("*** /quit           Exit the preview");
            Add("*** Up/Down: command history. Page Up/Down: scrollback.");
            Add("*** This is an offline mockup; messages are not sent.");
        }
        else if (command == "/clear") { Buffers[active].Lines.Clear(); Buffers[active].Scroll = 0; }
        else if (command == "/reload") ReloadConfig();
        else if (command == "/config")
        {
            Add("*** Config: " + PreviewConfig.PathName);
            Add("*** Nickname=" + nick + "; server=" + selectedServer + "; timestamps=" + (config.Timestamps ? "on" : "off"));
            Add("*** History=" + config.HistoryLimit + "; scrollback=" + config.ScrollbackLimit + "; /reload applies edits.");
        }
        else if (command == "/servers")
        {
            if (config.Servers.Count == 0) Add("*** No server profiles found. See /config.");
            foreach (PreviewConfig.Server s in config.Servers)
                Add("*** " + s.Name + ": " + (s.Host.Length == 0 ? "(missing host)" : s.Host) + ":" + s.Port + " TLS=" + (s.Tls ? "on" : "off") + (String.Equals(selectedServer, s.Name, StringComparison.OrdinalIgnoreCase) ? " [selected]" : ""));
            Add("*** Profiles are offline; selecting one does not connect.");
        }
        else if (command == "/server")
        {
            PreviewConfig.Server server = config.FindServer(argument);
            if (server == null) Add("*** Unknown profile. Use /servers to list profiles.");
            else { selectedServer = server.Name; Add("*** Selected " + server.Name + " (offline; no connection made)."); }
        }
        else if (command == "/nick")
        {
            if (argument.Length < 1 || argument.Length > 20 || argument.IndexOf(' ') >= 0) Add("*** Usage: /nick NAME (1-20 characters, no spaces)");
            else { string previous = nick; nick = argument; Add("*** " + previous + " is now known as " + nick + " [local preview]"); }
        }
        else if (command == "/me")
        {
            if (argument.Length == 0) Add("*** Usage: /me ACTION");
            else Add("* " + nick + " " + argument + "  [local preview]");
        }
        else if (command == "/close")
        {
            if (active == 0) Add("*** The status window cannot be closed.");
            else { Buffers.RemoveAt(active); active = 0; Add("*** Demo window closed."); }
        }
        else if (command == "/join")
        {
            if (argument.Length == 0 || argument[0] != '#' || argument.IndexOf(' ') >= 0)
                Add("*** Usage: /join #channel");
            else
            {
                int index = Buffers.FindIndex(b => String.Equals(b.Name, argument, StringComparison.OrdinalIgnoreCase));
                if (index < 0) { Buffers.Add(new Buffer(argument)); index = Buffers.Count - 1; }
                active = index;
                Add("*** Demo window opened locally. No server connection.");
            }
        }
        else if (command == "/window")
        {
            int number;
            if (Int32.TryParse(argument, out number) && number >= 1 && number <= Buffers.Count) active = number - 1;
            else Add("*** Usage: /window N (see the numbered windows above)");
        }
        else if (text.StartsWith("/")) Add("*** Unknown demo command. Type /help.");
        else Add("<" + nick + "> " + text + "  [local preview]");
    }
    public static void Main()
    {
        try
        {
            Console.OutputEncoding = Encoding.UTF8;
            Console.TreatControlCAsInput = true;
            Buffers.Add(new Buffer("status"));
            ReloadConfig();
            Add("*** Welcome to BitchX Next - a native Windows console preview.");
            Add("*** This demo is offline. It does not connect to IRC.");
            Add("*** Try /join #lobby, type a message, then press Tab.");
            Add("*** Type /help to see available commands.");
            Draw();
            while (running)
            {
                if (Console.WindowWidth != lastWidth || Console.WindowHeight != lastHeight) Draw();
                if (!Console.KeyAvailable) { System.Threading.Thread.Sleep(50); continue; }
                ConsoleKeyInfo key = Console.ReadKey(true);
                if (key.Key == ConsoleKey.C && (key.Modifiers & ConsoleModifiers.Control) != 0) break;
                if (key.Key == ConsoleKey.Enter)
                {
                    string line = input; input = "";
                    if (!String.IsNullOrWhiteSpace(line)) { History.Add(line); if (History.Count > config.HistoryLimit) History.RemoveAt(0); }
                    historyIndex = History.Count; draft = ""; Command(line);
                }
                else if (key.Key == ConsoleKey.Backspace && input.Length > 0) input = input.Substring(0, input.Length - 1);
                else if (key.Key == ConsoleKey.Tab) active = (active + ((key.Modifiers & ConsoleModifiers.Shift) != 0 ? Buffers.Count - 1 : 1)) % Buffers.Count;
                else if (key.Key == ConsoleKey.UpArrow && History.Count > 0)
                {
                    if (historyIndex == History.Count) draft = input;
                    historyIndex = Math.Max(0, historyIndex - 1); input = History[historyIndex];
                }
                else if (key.Key == ConsoleKey.DownArrow && historyIndex < History.Count)
                {
                    historyIndex++; input = historyIndex == History.Count ? draft : History[historyIndex];
                }
                else if (key.Key == ConsoleKey.PageUp) Buffers[active].Scroll = Math.Min(Math.Max(0, Buffers[active].Lines.Count - 1), Buffers[active].Scroll + Math.Max(1, Console.WindowHeight - 5));
                else if (key.Key == ConsoleKey.PageDown) Buffers[active].Scroll = Math.Max(0, Buffers[active].Scroll - Math.Max(1, Console.WindowHeight - 5));
                else if (!Char.IsControl(key.KeyChar) && input.Length < 400) input += key.KeyChar;
                if (running) Draw();
            }
        }
        catch (Exception ex) { Console.ResetColor(); Console.Error.WriteLine("Unable to run the console preview: " + ex.Message); }
        finally { Console.ResetColor(); Console.TreatControlCAsInput = false; Console.Clear(); }
    }
}
