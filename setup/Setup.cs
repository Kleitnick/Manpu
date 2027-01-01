using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Effects;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using System.Windows.Shell;
using System.Windows.Threading;
using IOPath = System.IO.Path;
using Path = System.Windows.Shapes.Path;

[assembly: AssemblyTitle("Установка Манпу")]
[assembly: AssemblyProduct("Манпу")]
[assembly: AssemblyCompany("Manpu")]

class Setup
{
    Engine engine; Window w; string folder; bool removing, working, finished, update; string shown = "";
    readonly List<Path> arcs = new List<Path>(); double aim = 1, now = 1, lamp = 1, pulse; DateTime last = DateTime.Now, born = DateTime.Now;
    T Get<T>(string name) where T : class { return (T)w.FindName(name); }

    [STAThread]
    static int Main(string[] args)
    {
        string dir = null, shots = null; bool quiet = false, uninstall = false, wipe = false, desktop = true, start = true, login = false, moved = false;
        foreach (string a in args)
        {
            if (a.Equals("/S", StringComparison.OrdinalIgnoreCase)) quiet = true;
            else if (a == "/uninstall") uninstall = true;
            else if (a == "/wipe") wipe = true;
            else if (a == "/nodesktop") desktop = false;
            else if (a == "/nostart") start = false;
            else if (a == "/login") login = true;
            else if (a == "/moved") moved = true;
            else if (a.StartsWith("/D=")) dir = a.Substring(3).Trim('"');
            else if (a.StartsWith("/shots=")) shots = a.Substring(7).Trim('"');
        }
        try
        {
            var e = new Engine();
            if (IOPath.GetFileName(e.Self).Equals(Engine.RemoverName, StringComparison.OrdinalIgnoreCase)) uninstall = true;
            if (uninstall)
            {
                if (dir == null) dir = Engine.Ours(IOPath.GetDirectoryName(e.Self)) ? IOPath.GetDirectoryName(e.Self) : e.Installed();
                // The remover cannot delete itself while it works, so a copy does the job.
                if (!moved && shots == null && dir != null && e.Self.StartsWith(dir, StringComparison.OrdinalIgnoreCase))
                {
                    string copy = IOPath.Combine(IOPath.GetTempPath(), "manpu-remove-" + Guid.NewGuid().ToString("N").Substring(0, 8) + ".exe");
                    File.Copy(e.Self, copy);
                    // Nobody waits here: while this file runs, it cannot be deleted.
                    Process.Start(new ProcessStartInfo(copy, "/uninstall /moved " + (quiet ? "/S " : "") + (wipe ? "/wipe " : "") + "\"/D=" + dir + "\"") { UseShellExecute = false });
                    return 0;
                }
            }
            if (quiet)
            {
                if (uninstall) { if (dir == null) return 2; if (Engine.Running(dir).Count > 0) return 3; e.Uninstall(dir, wipe); if (moved) Vanish(e.Self); return 0; }
                dir = Engine.Fit(dir ?? e.Installed() ?? e.Usual());
                if (!e.HasPayload || e.Check(dir) != null) return 2;
                if (Engine.Running(dir).Count > 0) return 3;
                e.Install(dir, desktop, start, login);
                return 0;
            }
            return new Setup().Run(e, uninstall, dir, shots, moved);
        }
        catch (Exception x)
        {
            if (moved) Vanish(Assembly.GetExecutingAssembly().Location);
            if (!quiet) MessageBox.Show(x is Problem ? x.Message : "Не получилось запустить установку.\n" + x.Message, "Манпу", MessageBoxButton.OK, MessageBoxImage.Warning);
            return 1;
        }
    }
    static void Vanish(string self)
    {
        try { Process.Start(new ProcessStartInfo("cmd.exe", "/c ping 127.0.0.1 -n 4 >nul & del /f /q \"" + self + "\"") { CreateNoWindow = true, UseShellExecute = false }); } catch (Exception) { }
    }
    static Stream Resource(string name) { return Assembly.GetExecutingAssembly().GetManifestResourceStream(name); }

    int Run(Engine e, bool uninstall, string dir, string shots, bool moved)
    {
        engine = e; removing = uninstall;
        bool first; var one = new Mutex(true, "ManpuSetup", out first);
        if (!first && shots == null) { MessageBox.Show("Установка уже открыта.", "Манпу"); return 1; }
        var app = new Application { ShutdownMode = ShutdownMode.OnMainWindowClose };
        using (var s = Resource("Window.xaml")) w = (Window)XamlReader.Load(s);
        // The typeface comes with the installer, a private folder is enough for it.
        string fonts = IOPath.Combine(IOPath.GetTempPath(), "manpu-setup-" + Guid.NewGuid().ToString("N").Substring(0, 8));
        Directory.CreateDirectory(fonts);
        foreach (string f in new[] { "ManpuL-400.ttf", "ManpuL-500.ttf", "ManpuC-400.ttf", "ManpuC-500.ttf" }) using (var s = Resource(f)) using (var o = File.Create(IOPath.Combine(fonts, f))) s.CopyTo(o);
        w.FontFamily = new FontFamily(new Uri("file:///" + fonts.Replace('\\', '/') + "/"), "./#ManpuL, ./#ManpuC, Segoe UI Variable Display, Segoe UI");
        using (var s = Resource("icon.ico")) w.Icon = BitmapFrame.Create(s, BitmapCreateOptions.None, BitmapCacheOption.OnLoad);
        WindowChrome.SetWindowChrome(w, new WindowChrome { CaptionHeight = 0, CornerRadius = new CornerRadius(0), GlassFrameThickness = new Thickness(0, 0, 0, 1), ResizeBorderThickness = new Thickness(0), UseAeroCaptionButtons = false });
        w.SourceInitialized += delegate { int round = 2, dark = 1; IntPtr h = new WindowInteropHelper(w).Handle; try { DwmSetWindowAttribute(h, 33, ref round, 4); DwmSetWindowAttribute(h, 20, ref dark, 4); } catch (Exception) { } };
        w.Title = removing ? "Удаление Манпу" : "Установка Манпу";
        Draw(); Wire();
        string had = e.Installed();
        folder = dir ?? had ?? e.Usual();
        if (!removing && !e.HasPayload) { removing = true; }
        update = !removing && had != null;
        Get<TextBlock>("Version").Text = "версия " + e.Version;
        if (update)
        {
            Get<TextBlock>("StartTitle").Text = e.InstalledVersion() == e.Version ? "Переустановить" : "Обновить";
            Get<TextBlock>("StartTitle").FontSize = 46;
            Get<TextBlock>("StartSub").Text = e.InstalledVersion() == e.Version ? "Эта версия «Манпу» уже стоит. Полка и история сохранятся." : "Сейчас стоит " + e.InstalledVersion() + ". Полка и история сохранятся.";
            Get<Button>("Go").Content = e.InstalledVersion() == e.Version ? "Переустановить" : "Обновить";
            Get<Button>("Remove").Visibility = Visibility.Visible;
            Get<CheckBox>("OnDesktop").IsChecked = Engine.HasDesktop(); Get<CheckBox>("OnStart").IsChecked = Engine.HasStart(); Get<CheckBox>("OnLogin").IsChecked = Engine.HasLogin();
        }
        Place(folder);
        CompositionTarget.Rendering += Frame;
        w.Loaded += delegate { Show(removing ? "PageRemove" : "PageStart"); if (shots != null) Shoot(shots); };
        app.Run(w);
        try { Directory.Delete(fonts, true); } catch (Exception) { }
        if (moved) Vanish(e.Self);
        GC.KeepAlive(one);
        return finished ? 0 : 1;
    }
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window, int what, ref int value, int size);

    // The sign and its light
    static readonly string[] Curves = { "M29,5 C29,14 34,19 43,19", "M43,29 C34,29 29,34 29,43", "M19,43 C19,34 14,29 5,29", "M5,19 C14,19 19,14 19,5" };
    void Draw()
    {
        var layers = new[] { Get<Canvas>("Base"), Get<Canvas>("Halo"), Get<Canvas>("Glow"), Get<Canvas>("Core") };
        double[] thick = { 3.4, 5.5, 3.8, 3.4 };
        for (int l = 0; l < 4; l++)
        {
            foreach (string c in Curves)
            {
                var p = new Path { Data = Geometry.Parse(c), StrokeThickness = thick[l], StrokeStartLineCap = PenLineCap.Round, StrokeEndLineCap = PenLineCap.Round, StrokeDashCap = PenLineCap.Round };
                p.Stroke = l == 0 ? new SolidColorBrush(Color.FromArgb(34, 255, 230, 238)) : l == 3 ? (Brush)new LinearGradientBrush(new GradientStopCollection { new GradientStop(Color.FromRgb(255, 246, 249), 0), new GradientStop(Color.FromRgb(255, 179, 197), 0.55), new GradientStop(Color.FromRgb(236, 138, 170), 1) }, new Point(0, 0), new Point(48, 48)) { MappingMode = BrushMappingMode.Absolute } : new SolidColorBrush(Color.FromRgb(255, 140, 170));
                layers[l].Children.Add(p);
                if (l > 0) { p.Tag = Length(p.Data); arcs.Add(p); }
            }
        }
        // The blur is measured before the sign is scaled up.
        layers[1].Effect = new BlurEffect { Radius = 13, RenderingBias = RenderingBias.Quality }; layers[2].Effect = new BlurEffect { Radius = 4, RenderingBias = RenderingBias.Quality };
        foreach (var c in layers) { c.Width = 48; c.Height = 48; }
        layers[0].Opacity = 1;
    }
    static double Length(Geometry g)
    {
        double sum = 0; var flat = g.GetFlattenedPathGeometry(0.01, ToleranceType.Absolute);
        foreach (var f in flat.Figures) { Point at = f.StartPoint; foreach (var s in f.Segments) { var many = s as PolyLineSegment; if (many != null) foreach (var p in many.Points) { sum += (p - at).Length; at = p; } var one = s as LineSegment; if (one != null) { sum += (one.Point - at).Length; at = one.Point; } } }
        return sum;
    }
    void Light(double part)
    {
        for (int i = 0; i < arcs.Count; i++)
        {
            var p = arcs[i]; double own = Math.Max(0, Math.Min(1, part * 4 - i % 4)), length = (double)p.Tag / p.StrokeThickness;
            p.Visibility = own < 0.004 ? Visibility.Hidden : Visibility.Visible;
            p.StrokeDashArray = own > 0.999 ? null : new DoubleCollection { Math.Max(0.001, length * own), 100 };
        }
    }
    void Frame(object s, EventArgs e)
    {
        DateTime t = DateTime.Now; double dt = Math.Min(0.05, (t - last).TotalSeconds), x = (t - born).TotalSeconds; last = t;
        if (dt <= 0) return;
        double before = now; now += (aim - now) * (1 - Math.Exp(-dt * 5)); if (Math.Abs(aim - now) < 0.0008) now = aim;
        if (before != now || x < 0.5) Light(now);
        lamp += ((working ? 0.55 + 0.45 * now : 1) - lamp) * (1 - Math.Exp(-dt * 3)); pulse *= Math.Exp(-dt * 1.6);
        double breath = 0.5 + 0.5 * Math.Sin(x * (working ? 2.4 : 1.1)), rise = 1 - Math.Pow(1 - Math.Min(1, x / 1.4), 3);
        Get<Canvas>("Halo").Opacity = rise * lamp * (0.50 + 0.26 * breath + 0.5 * pulse); Get<Canvas>("Glow").Opacity = rise * lamp * (0.55 + 0.25 * breath + 0.3 * pulse); Get<Canvas>("Core").Opacity = rise;
        var scale = Get<ScaleTransform>("MarkScale"); scale.ScaleX = scale.ScaleY = 5.4 * (0.90 + 0.10 * rise) * (1 + 0.012 * breath + 0.06 * pulse);
        Get<RotateTransform>("MarkTurn").Angle = -6 + 1.6 * Math.Sin(x * 0.5); Get<TranslateTransform>("MarkMove").Y = 7 * Math.Sin(x * 0.8);
        Drift("LightA", 46 * Math.Sin(x * 0.31), 34 * Math.Cos(x * 0.24)); Drift("LightB", 70 * Math.Cos(x * 0.22), 40 * Math.Sin(x * 0.35)); Drift("LightC", 60 * Math.Sin(x * 0.27 + 1), 50 * Math.Cos(x * 0.19));
    }
    void Drift(string name, double x, double y) { var m = Get<TranslateTransform>(name); m.X = x; m.Y = y; }

    // Pages
    static readonly string[] Pages = { "PageStart", "PageWork", "PageDone", "PageRemove" };
    void Show(string name)
    {
        if (shown == name) return;
        foreach (string p in Pages)
        {
            var el = Get<StackPanel>(p);
            if (p == shown) { var fade = new DoubleAnimation(0, TimeSpan.FromMilliseconds(200)); fade.Completed += delegate { if (shown != el.Name) el.Visibility = Visibility.Collapsed; }; el.IsHitTestVisible = false; el.BeginAnimation(UIElement.OpacityProperty, fade); }
        }
        shown = name;
        var page = Get<StackPanel>(name); page.Visibility = Visibility.Visible; page.IsHitTestVisible = true; page.Opacity = 1; page.BeginAnimation(UIElement.OpacityProperty, null);
        int i = 0; var ease = new QuinticEase { EasingMode = EasingMode.EaseOut };
        foreach (FrameworkElement c in page.Children)
        {
            var move = new TranslateTransform(0, 26); c.RenderTransform = move;
            var wait = TimeSpan.FromMilliseconds(130 + 55 * i++); double full = c.Name == "WipeNote" ? 0 : 1;
            c.Opacity = 0;
            c.BeginAnimation(UIElement.OpacityProperty, new DoubleAnimation(0, full, TimeSpan.FromMilliseconds(420)) { BeginTime = wait, EasingFunction = ease });
            move.BeginAnimation(TranslateTransform.YProperty, new DoubleAnimation(26, 0, TimeSpan.FromMilliseconds(700)) { BeginTime = wait, EasingFunction = ease });
        }
    }
    void Note(string name, string text) { var n = Get<TextBlock>(name); n.Text = text ?? ""; n.Visibility = text == null ? Visibility.Collapsed : Visibility.Visible; }
    static string Size(long n) { return n >= 1L << 30 ? Math.Round(n / 1073741824.0) + " ГБ" : Math.Round(n / 1048576.0) + " МБ"; }
    void Place(string to)
    {
        folder = to; Get<TextBlock>("FolderText").Text = to; Get<TextBlock>("FolderText").ToolTip = to;
        string free = ""; try { free = ", свободно " + Size(new DriveInfo(IOPath.GetPathRoot(to)).AvailableFreeSpace); } catch (Exception) { }
        Get<TextBlock>("SpaceText").Text = "Нужно " + Size(engine.Total) + free;
        string bad = engine.HasPayload ? engine.Check(to) : null; Note("StartNote", bad); Get<Button>("Go").IsEnabled = bad == null;
    }
    void Wire()
    {
        Get<Border>("Drag").MouseLeftButtonDown += delegate { w.DragMove(); };
        Get<Button>("Min").Click += delegate { w.WindowState = WindowState.Minimized; };
        Get<Button>("Close").Click += delegate { w.Close(); };
        w.Closing += (s, e) => { if (working) { e.Cancel = true; if (!removing) Stop(); } };
        w.KeyDown += (s, e) => { if (e.Key == Key.Escape) w.Close(); };
        Get<Button>("Browse").Click += delegate { string to = Picker.Ask(w, folder); if (to != null) Place(Engine.Fit(to)); };
        Get<Button>("Go").Click += delegate { Begin(false); };
        Get<Button>("Cancel").Click += delegate { Stop(); };
        Get<Button>("Finish").Click += delegate { w.Close(); };
        Get<Button>("Open").Click += delegate { try { Process.Start(new ProcessStartInfo(IOPath.Combine(folder, Engine.Exe)) { WorkingDirectory = folder, UseShellExecute = true }); } catch (Exception) { } w.Close(); };
        Get<Button>("Remove").Click += delegate { removing = true; Show("PageRemove"); };
        Get<Button>("Keep").Click += delegate { if (update) { removing = false; Show("PageStart"); } else w.Close(); };
        Get<Button>("Wipe").Click += delegate { Begin(true); };
        var wipe = Get<CheckBox>("WipeData"); RoutedEventHandler tick = delegate { bool on = wipe.IsChecked == true; Get<TextBlock>("WipeNote").BeginAnimation(UIElement.OpacityProperty, new DoubleAnimation(on ? 1 : 0, TimeSpan.FromMilliseconds(220))); Get<TextBlock>("RemoveText").Text = on ? "Вместе с программой удалятся полка, история просмотра, отметки серий и вход." : "Полка, история и вход останутся на компьютере. Если поставите программу снова, всё будет на месте."; }; wipe.Checked += tick; wipe.Unchecked += tick;
    }
    void Stop() { if (engine.Cancel) return; engine.Cancel = true; Get<TextBlock>("WorkText").Text = "Отменяем и убираем за собой"; Get<Button>("Cancel").IsEnabled = false; }
    bool asked;
    void Begin(bool remove)
    {
        removing = remove; string note = remove ? "RemoveNote" : "StartNote"; var button = Get<Button>(remove ? "Wipe" : "Go");
        if (Engine.Running(folder).Count > 0)
        {
            if (!asked) { asked = true; Note(note, "«Манпу» сейчас открыт. Нажмите ещё раз, и я его закрою."); return; }
            Note(note, "Закрываем «Манпу»"); button.IsEnabled = false;
            Work(delegate { return Engine.AskToClose(folder) ? null : "Не получилось закрыть «Манпу». Закройте его сами."; }, bad => { button.IsEnabled = true; Note(note, bad); if (bad == null) Begin(remove); });
            return;
        }
        asked = false; Note(note, null);
        bool desktop = Get<CheckBox>("OnDesktop").IsChecked == true, start = Get<CheckBox>("OnStart").IsChecked == true, login = Get<CheckBox>("OnLogin").IsChecked == true, wipe = Get<CheckBox>("WipeData").IsChecked == true;
        Get<TextBlock>("WorkTitle").Text = remove ? "Удаляем" : update ? "Обновляем" : "Устанавливаем"; Get<TextBlock>("WorkText").Text = remove ? "Убираем файлы" : "Готовим папку";
        var cancel = Get<Button>("Cancel"); cancel.Visibility = remove ? Visibility.Collapsed : Visibility.Visible; cancel.IsEnabled = true;
        engine.Cancel = false; working = true; aim = remove ? 1 : 0; if (!remove) now = 0; Light(now); Show("PageWork");
        engine.Report = (part, text) => w.Dispatcher.BeginInvoke((Action)delegate { aim = remove ? 1 - part : part; if (!engine.Cancel) Get<TextBlock>("WorkText").Text = text; if (part > 0.9) cancel.IsEnabled = false; });
        Work(delegate
        {
            var clock = Stopwatch.StartNew();
            if (remove) engine.Uninstall(folder, wipe); else engine.Install(folder, desktop, start, login);
            // The light has time to come to its end.
            int rest = 1500 - (int)clock.ElapsedMilliseconds; if (rest > 0) Thread.Sleep(rest);
            Thread.Sleep(650); return null;
        }, bad => { working = false; if (bad == "stop") { aim = 1; Show("PageStart"); Place(folder); return; } End(remove, bad); });
    }
    void End(bool remove, string bad)
    {
        finished = bad == null; var open = Get<Button>("Open"); var title = Get<TextBlock>("DoneTitle"); var text = Get<TextBlock>("DoneText");
        open.Visibility = remove || bad != null ? Visibility.Collapsed : Visibility.Visible; open.IsDefault = open.Visibility == Visibility.Visible;
        Get<Button>("Finish").Margin = new Thickness(open.Visibility == Visibility.Visible ? 10 : 0, 0, 0, 0);
        title.FontSize = bad != null ? 46 : 58; title.Text = bad != null ? "Не получилось" : remove ? "Удалено" : "Готово"; text.Text = bad ?? (remove ? "«Манпу» больше нет на этом компьютере." : update ? "«Манпу» обновлён до версии " + engine.Version + "." : "«Манпу» установлен. Приятного просмотра.");
        if (bad != null) aim = remove ? 1 : 0.12; else if (!remove) { aim = 1; pulse = 1; }
        Show("PageDone");
    }
    void Work(Func<string> job, Action<string> then)
    {
        var t = new Thread(delegate()
        {
            string bad;
            try { bad = job(); }
            catch (Stopped) { bad = "stop"; }
            catch (Problem x) { bad = x.Message; }
            catch (UnauthorizedAccessException) { bad = "Windows не разрешает писать в эту папку. Выберите другую."; }
            catch (Exception x) { bad = x.Message; }
            w.Dispatcher.BeginInvoke((Action)delegate { then(bad); });
        });
        t.IsBackground = true; t.SetApartmentState(ApartmentState.STA); t.Start();
    }

    // For checks: an unseen window goes through its own buttons and keeps pictures of every page.
    void Shoot(string to)
    {
        Directory.CreateDirectory(to); int n = 0, stage = 0; w.Opacity = 0; w.ShowInTaskbar = false; bool real = engine.HasPayload && !string.IsNullOrEmpty(Environment.GetEnvironmentVariable("MANPU_SETUP_TEST"));
        Action<string> press = name => Get<Button>(name).RaiseEvent(new RoutedEventArgs(System.Windows.Controls.Primitives.ButtonBase.ClickEvent));
        Action<string> shot = name =>
        {
            var b = new RenderTargetBitmap(940, 590, 96, 96, PixelFormats.Pbgra32); b.Render(Get<Grid>("Root"));
            var enc = new PngBitmapEncoder(); enc.Frames.Add(BitmapFrame.Create(b)); using (var o = File.Create(IOPath.Combine(to, n++ + "-" + name + ".png"))) enc.Save(o);
            File.AppendAllText(IOPath.Combine(to, "log.txt"), name + ": " + shown + ", " + Get<TextBlock>("WorkText").Text + ", " + Get<TextBlock>("DoneTitle").Text + ", программа на месте: " + File.Exists(IOPath.Combine(folder, Engine.Exe)) + "\r\n");
        };
        var clock = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(1700) };
        clock.Tick += delegate
        {
            if (stage == 0) { shot("start"); if (!real) { stage = 9; End(false, "На диске не хватает места."); return; } Get<CheckBox>("OnLogin").IsChecked = true; stage = 1; press("Go"); }
            else if (stage == 1) { shot("cancel"); stage = 2; press("Cancel"); }
            else if (stage == 2) { if (shown != "PageStart") return; shot("cancelled"); stage = 3; press("Go"); }
            else if (stage == 3) { shot("work"); if (shown == "PageDone") stage = 4; }
            else if (stage == 4) { shot("done"); stage = 5; Show("PageRemove"); Get<CheckBox>("WipeData").IsChecked = true; }
            else if (stage == 5) { shot("remove"); stage = 6; press("Wipe"); }
            else if (stage == 6) { shot("removing"); if (shown == "PageDone") stage = 7; }
            else { shot("end"); clock.Stop(); w.Close(); }
        };
        clock.Start();
    }
}

// The modern folder window of Windows
static class Picker
{
    public static string Ask(Window owner, string from)
    {
        var d = (IFileOpenDialog)new FileOpenDialog();
        try
        {
            uint o; d.GetOptions(out o); d.SetOptions(o | 0x20 | 0x40); d.SetTitle("Куда поставить «Манпу»");
            string near = from; while (near != null && !Directory.Exists(near)) near = IOPath.GetDirectoryName(near);
            if (near != null) { IShellItem at; Guid id = typeof(IShellItem).GUID; if (SHCreateItemFromParsingName(near, IntPtr.Zero, ref id, out at) == 0) d.SetFolder(at); }
            if (d.Show(new WindowInteropHelper(owner).Handle) != 0) return null;
            IShellItem item; d.GetResult(out item); string path; item.GetDisplayName(0x80058000, out path); return path;
        }
        finally { Marshal.FinalReleaseComObject(d); }
    }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHCreateItemFromParsingName(string path, IntPtr context, ref Guid id, out IShellItem item);
    [ComImport, Guid("DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7")] class FileOpenDialog { }
    [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellItem { void BindToHandler(IntPtr c, ref Guid b, ref Guid i, out IntPtr r); void GetParent(out IShellItem p); void GetDisplayName(uint kind, [MarshalAs(UnmanagedType.LPWStr)] out string name); void GetAttributes(uint m, out uint a); void Compare(IShellItem i, uint h, out int o); }
    [ComImport, Guid("D57C7288-D4AD-4768-BE02-9D969532D960"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IFileOpenDialog
    {
        [PreserveSig] int Show(IntPtr owner); void SetFileTypes(uint n, IntPtr t); void SetFileTypeIndex(uint i); void GetFileTypeIndex(out uint i); void Advise(IntPtr e, out uint c); void Unadvise(uint c);
        void SetOptions(uint o); void GetOptions(out uint o); void SetDefaultFolder(IShellItem i); void SetFolder(IShellItem i); void GetFolder(out IShellItem i); void GetCurrentSelection(out IShellItem i);
        void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string n); void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string n); void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string t); void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string t); void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string t); void GetResult(out IShellItem i);
    }
}
