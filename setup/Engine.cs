// Everything that touches the disk. The window only shows what happens here.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using Microsoft.Win32;

class Item { public string Name; public long Size; }
class Piece { public long At; public int Packed; public int Size; public string Sum; }
class Stopped : Exception { }
class Problem : Exception { public Problem(string text) : base(text) { } }

class Engine
{
    public const string Product = "Манпу", Exe = "Manpu.exe", App = "ManpuApp.exe", ListName = "manpu.install", RemoverName = "uninstall.exe";
    const string LinkKey = @"Software\Classes\manpu";
    const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Manpu", RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    // Checks work in a folder and a registry branch of their own and leave the computer alone.
    static readonly string Test = Environment.GetEnvironmentVariable("MANPU_SETUP_TEST");
    static string Branch(string key) { return string.IsNullOrEmpty(Test) ? key : @"Software\ManpuSetupTest\" + key; }
    static string Folder(Environment.SpecialFolder real, string test) { return string.IsNullOrEmpty(Test) ? Environment.GetFolderPath(real) : Directory.CreateDirectory(Path.Combine(Test, test)).FullName; }
    static string Desktop { get { return Path.Combine(Folder(Environment.SpecialFolder.DesktopDirectory, "desktop"), Product + ".lnk"); } }
    static string StartMenu { get { return Path.Combine(Folder(Environment.SpecialFolder.Programs, "start"), Product + ".lnk"); } }
    static string UserData { get { return Path.Combine(Folder(Environment.SpecialFolder.ApplicationData, "data"), "YummyAnime"); } }

    public readonly string Self = Assembly.GetExecutingAssembly().Location;
    public readonly string Version = Assembly.GetExecutingAssembly().GetName().Version.ToString(3);
    public readonly List<Item> Files = new List<Item>();
    readonly List<Piece> pieces = new List<Piece>();
    long stub;
    public long Total;
    public volatile bool Cancel;
    public Action<double, string> Report = delegate { };
    public bool HasPayload { get { return pieces.Count > 0; } }

    public Engine()
    {
        using (var s = Open())
        {
            stub = s.Length;
            if (s.Length < 40) return;
            s.Seek(-32, SeekOrigin.End);
            var r = new BinaryReader(s);
            long size = r.ReadInt64(), where = r.ReadInt64(), length = r.ReadInt64();
            if (Encoding.ASCII.GetString(r.ReadBytes(8)) != "MANPUSET") return;
            if (size < 1 || where < size || length < 1 || where + length + 32 != s.Length) throw new Problem("Файл установки повреждён. Скачайте его ещё раз.");
            stub = size;
            s.Seek(where, SeekOrigin.Begin);
            long at = size;
            foreach (string line in Encoding.UTF8.GetString(r.ReadBytes((int)length)).Split('\n'))
            {
                string[] p = line.Split('\t');
                if (p[0] == "F" && p.Length == 3) { Files.Add(new Item { Size = long.Parse(p[1]), Name = Safe(p[2]) }); Total += long.Parse(p[1]); }
                if (p[0] == "P" && p.Length == 4) { pieces.Add(new Piece { At = at, Packed = int.Parse(p[1]), Size = int.Parse(p[2]), Sum = p[3] }); at += int.Parse(p[1]); }
            }
        }
    }
    FileStream Open() { return new FileStream(Self, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete); }
    static string Safe(string name)
    {
        if (name.Length == 0 || Path.IsPathRooted(name) || name.IndexOf(':') >= 0 || Array.IndexOf(name.Split('\\', '/'), "..") >= 0) throw new Problem("Файл установки повреждён. Скачайте его ещё раз.");
        return name;
    }

    // Where the program is or may be
    public string Installed()
    {
        using (var k = Registry.CurrentUser.OpenSubKey(Branch(UninstallKey)))
        {
            string at = k == null ? null : k.GetValue("InstallLocation") as string;
            return !string.IsNullOrEmpty(at) && File.Exists(Path.Combine(at, ListName)) ? at : null;
        }
    }
    public string InstalledVersion() { using (var k = Registry.CurrentUser.OpenSubKey(Branch(UninstallKey))) return k == null ? "" : (k.GetValue("DisplayVersion") as string ?? ""); }
    public string Usual() { return Path.Combine(Folder(Environment.SpecialFolder.LocalApplicationData, "local"), "Programs", "Manpu"); }
    public static bool Ours(string folder) { return File.Exists(Path.Combine(folder, ListName)); }
    // A folder with foreign files is never used directly.
    public static string Fit(string folder)
    {
        folder = Path.GetFullPath(folder);
        if (Ours(folder) || string.Equals(Path.GetFileName(folder.TrimEnd('\\')), "Manpu", StringComparison.OrdinalIgnoreCase) && Free(folder)) return folder;
        return Path.Combine(folder, "Manpu");
    }
    static bool Free(string folder) { return !Directory.Exists(folder) || Directory.GetFileSystemEntries(folder).Length == 0; }
    public string Check(string folder)
    {
        try
        {
            string root = Path.GetPathRoot(folder);
            if (string.IsNullOrEmpty(root) || root.StartsWith(@"\\")) return "Выберите папку на диске этого компьютера";
            if (!Ours(folder) && !Free(folder)) return "В папке " + folder + " уже лежат другие файлы. Выберите другую.";
            if (new DriveInfo(root).AvailableFreeSpace < Total + (200L << 20)) return "На диске " + root.TrimEnd('\\') + " не хватает места";
            return null;
        }
        catch (Exception) { return "Эта папка не подходит. Выберите другую."; }
    }
    public static bool HasDesktop() { return File.Exists(Desktop); }
    public static bool HasStart() { return File.Exists(StartMenu); }
    public static bool HasLogin() { using (var k = Registry.CurrentUser.OpenSubKey(Branch(RunKey))) return k != null && k.GetValue("Manpu") != null; }

    // The running program
    public static List<Process> Running(string folder)
    {
        var list = new List<Process>();
        var all = new List<Process>(Process.GetProcessesByName("Manpu")); all.AddRange(Process.GetProcessesByName("ManpuApp"));
        foreach (var p in all)
        {
            try { if (p.MainModule.FileName.StartsWith(folder.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase)) { list.Add(p); continue; } }
            catch (Exception) { }
            p.Dispose();
        }
        return list;
    }
    // Asks the program to close like its own cross does, so it can save its place.
    public static bool AskToClose(string folder)
    {
        foreach (var p in Running(folder)) try { p.CloseMainWindow(); } catch (Exception) { }
        for (int i = 0; i < 40; i++) { if (Running(folder).Count == 0) return true; Thread.Sleep(200); }
        return false;
    }

    // Installation. New files are unpacked beside and take their places only when all of them are ready.
    public void Install(string folder, bool desktop, bool start, bool login)
    {
        bool made = !Directory.Exists(folder);
        string fresh = Path.Combine(folder, ".new"), old = Path.Combine(folder, ".old");
        try
        {
            Directory.CreateDirectory(folder);
            Clear(fresh); Clear(old);
            Directory.CreateDirectory(fresh);
            Unpack(fresh);
            Report(0.93, "Раскладываем файлы");
            if (Cancel) throw new Stopped();
        }
        catch (Exception)
        {
            Clear(fresh);
            if (made) try { Directory.Delete(folder); } catch (Exception) { }
            throw;
        }
        var moved = new List<string>(); var placed = new List<string>();
        try
        {
            foreach (string name in Listed(folder)) if (File.Exists(Path.Combine(folder, name))) { Move(folder, old, name); moved.Add(name); }
            foreach (var f in Files) { Move(fresh, folder, f.Name); placed.Add(f.Name); }
            using (var s = Open()) using (var o = File.Create(Path.Combine(folder, RemoverName))) Copy(s, o, stub);
            var text = new StringBuilder();
            foreach (var f in Files) text.Append(f.Name).Append('\n');
            File.WriteAllText(Path.Combine(folder, ListName), text.Append(RemoverName).Append('\n').ToString(), new UTF8Encoding(false));
        }
        catch (Exception)
        {
            // Something is busy: everything goes back to where it was.
            foreach (string name in placed) try { File.Delete(Path.Combine(folder, name)); } catch (Exception) { }
            foreach (string name in moved) try { string to = Path.Combine(folder, name); if (File.Exists(to)) File.Delete(to); Move(old, folder, name); } catch (Exception) { }
            Clear(fresh); Clear(old);
            throw new Problem("Не получилось заменить файлы. Закройте «Манпу» и попробуйте ещё раз.");
        }
        Report(0.97, "Делаем ярлыки");
        Clear(fresh); Clear(old);
        string exe = Path.Combine(folder, Exe);
        Shortcut(Desktop, exe, desktop); Shortcut(StartMenu, exe, start);
        using (var k = Registry.CurrentUser.CreateSubKey(Branch(RunKey))) if (login) k.SetValue("Manpu", "\"" + exe + "\""); else k.DeleteValue("Manpu", false);
        // Invitations to a room are links of the program.
        using (var k = Registry.CurrentUser.CreateSubKey(Branch(LinkKey))) { k.SetValue("", "URL:" + Product); k.SetValue("URL Protocol", ""); using (var c = k.CreateSubKey(@"shell\open\command")) c.SetValue("", "\"" + exe + "\" \"%1\""); }
        using (var k = Registry.CurrentUser.CreateSubKey(Branch(UninstallKey)))
        {
            string remover = "\"" + Path.Combine(folder, RemoverName) + "\"";
            k.SetValue("DisplayName", Product); k.SetValue("DisplayVersion", Version); k.SetValue("Publisher", "Manpu"); k.SetValue("DisplayIcon", exe + ",0");
            k.SetValue("InstallLocation", folder); k.SetValue("UninstallString", remover + " /uninstall"); k.SetValue("QuietUninstallString", remover + " /uninstall /S");
            k.SetValue("EstimatedSize", (int)(Total >> 10), RegistryValueKind.DWord); k.SetValue("NoModify", 1, RegistryValueKind.DWord); k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
        }
        Report(1, "Готово");
    }
    void Unpack(string to)
    {
        int next = 0; long left = 0, done = 0; FileStream o = null;
        try
        {
            using (var s = Open()) using (var h = SHA256.Create())
                foreach (var p in pieces)
                {
                    if (Cancel) throw new Stopped();
                    byte[] raw = new byte[p.Packed];
                    s.Seek(p.At, SeekOrigin.Begin);
                    for (int got = 0; got < raw.Length;) { int n = s.Read(raw, got, raw.Length - got); if (n < 1) throw new Problem("Файл установки повреждён. Скачайте его ещё раз."); got += n; }
                    byte[] data = Lzms.Open(raw, p.Size);
                    if (Convert.ToBase64String(h.ComputeHash(data)) != p.Sum) throw new Problem("Файл установки повреждён. Скачайте его ещё раз.");
                    for (int at = 0; at < data.Length || left == 0 && next < Files.Count && Files[next].Size == 0;)
                    {
                        if (o == null)
                        {
                            string path = Path.Combine(to, Files[next].Name);
                            Directory.CreateDirectory(Path.GetDirectoryName(path));
                            o = File.Create(path); left = Files[next].Size;
                        }
                        int n = (int)Math.Min(Math.Min(left, data.Length - at), 2 << 20);
                        o.Write(data, at, n); at += n; left -= n; done += n;
                        if (left == 0) { o.Dispose(); o = null; next++; }
                        if (Cancel) throw new Stopped();
                        Report(0.92 * done / Total, "Распаковываем");
                    }
                }
            if (next != Files.Count) throw new Problem("Файл установки повреждён. Скачайте его ещё раз.");
        }
        finally { if (o != null) o.Dispose(); }
    }
    static void Copy(Stream from, Stream to, long size)
    {
        byte[] b = new byte[1 << 16];
        while (size > 0) { int n = from.Read(b, 0, (int)Math.Min(b.Length, size)); if (n < 1) break; to.Write(b, 0, n); size -= n; }
    }
    static void Move(string from, string to, string name)
    {
        string target = Path.Combine(to, name);
        Directory.CreateDirectory(Path.GetDirectoryName(target));
        // An antivirus may hold a fresh file for a moment.
        for (int i = 0; ; i++) try { File.Move(Path.Combine(from, name), target); return; } catch (IOException) { if (i > 12) throw; Thread.Sleep(150); }
    }
    static void Clear(string folder) { for (int i = 0; i < 8 && Directory.Exists(folder); i++) try { Directory.Delete(folder, true); } catch (Exception) { Thread.Sleep(120); } }
    static List<string> Listed(string folder)
    {
        var list = new List<string>(); string path = Path.Combine(folder, ListName);
        if (File.Exists(path)) foreach (string line in File.ReadAllLines(path)) if (line.Trim().Length > 0) list.Add(Safe(line.Trim()));
        return list;
    }

    // Removal takes away only the files from the list.
    public void Uninstall(string folder, bool wipe)
    {
        if (!Ours(folder)) throw new Problem("В этой папке нет «Манпу».");
        List<string> list = Listed(folder); int n = 0;
        var folders = new SortedSet<string>(Comparer<string>.Create((x, y) => y.Length != x.Length ? y.Length.CompareTo(x.Length) : string.CompareOrdinal(x, y)));
        // The program itself goes first: if it is busy, nothing else is broken yet. The remover goes last.
        list.Sort((x, y) => { int a = x == Exe || x == App ? 0 : x == RemoverName ? 2 : 1, b = y == Exe || y == App ? 0 : y == RemoverName ? 2 : 1; return a != b ? a - b : string.CompareOrdinal(x, y); });
        foreach (string name in list)
        {
            string path = Path.Combine(folder, name);
            for (int i = 0; File.Exists(path); i++) try { File.Delete(path); } catch (Exception) { if (i > 25) throw new Problem(name == Exe || name == App ? "«Манпу» ещё работает. Закройте его и попробуйте снова." : "Не получилось удалить файл " + name); Thread.Sleep(200); }
            for (string d = Path.GetDirectoryName(name); !string.IsNullOrEmpty(d); d = Path.GetDirectoryName(d)) folders.Add(d);
            Report(0.8 * ++n / list.Count, "Убираем файлы");
            if (n % 6 == 0) Thread.Sleep(25);
        }
        foreach (string d in folders) try { Directory.Delete(Path.Combine(folder, d)); } catch (Exception) { }
        Report(0.88, "Убираем ярлыки");
        Shortcut(Desktop, null, false); Shortcut(StartMenu, null, false);
        using (var k = Registry.CurrentUser.OpenSubKey(Branch(RunKey), true)) if (k != null) k.DeleteValue("Manpu", false);
        Registry.CurrentUser.DeleteSubKeyTree(Branch(UninstallKey), false); Registry.CurrentUser.DeleteSubKeyTree(Branch(LinkKey), false);
        File.Delete(Path.Combine(folder, ListName));
        try { Directory.Delete(folder); } catch (Exception) { }
        // The shelf is removed only by the tick, and only if the folder is really the one of the program.
        if (wipe && File.Exists(Path.Combine(UserData, "yummy.sqlite"))) { Report(0.94, "Удаляем полку и историю"); Clear(UserData); }
        Report(1, "Готово");
    }

    static void Shortcut(string path, string exe, bool wanted)
    {
        if (!wanted) { if (File.Exists(path)) File.Delete(path); return; }
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        var link = (IShellLink)new ShellLink();
        link.SetPath(exe); link.SetWorkingDirectory(Path.GetDirectoryName(exe)); link.SetDescription("Аниме, новости и ваш профиль"); link.SetIconLocation(exe, 0);
        ((System.Runtime.InteropServices.ComTypes.IPersistFile)link).Save(path, true);
        Marshal.FinalReleaseComObject(link);
    }
    [ComImport, Guid("00021401-0000-0000-C000-000000000046")] class ShellLink { }
    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("000214F9-0000-0000-C000-000000000046")]
    interface IShellLink
    {
        void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder file, int max, IntPtr data, uint flags);
        void GetIDList(out IntPtr list); void SetIDList(IntPtr list);
        void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder text, int max); void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string text);
        void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder dir, int max); void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string dir);
        void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder args, int max); void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string args);
        void GetHotkey(out short key); void SetHotkey(short key); void GetShowCmd(out int cmd); void SetShowCmd(int cmd);
        void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int max, out int index); void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string path, int index);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path, uint reserved); void Resolve(IntPtr window, uint flags); void SetPath([MarshalAs(UnmanagedType.LPWStr)] string file);
    }
}
