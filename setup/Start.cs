// The small file behind the icon. A big program on a hard disk starts for half a minute, because Windows reads it in thousands of jumps.
// This one shows the sign at once, reads the program in one long piece and only then starts it.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

static class Start
{
    const string App = "ManpuApp.exe";
    // In the order the program itself needs them.
    static readonly string[] first = { App, "icudtl.dat", "v8_context_snapshot.bin", "snapshot_blob.bin", "ffmpeg.dll", "chrome_100_percent.pak", "chrome_200_percent.pak", "resources.pak", @"locales\ru.pak", @"resources\app.asar", "libEGL.dll", "libGLESv2.dll", "d3dcompiler_47.dll" };
    public static volatile float Part;
    public static volatile int Pid;
    public static volatile bool Over;

    [STAThread]
    static int Main(string[] args)
    {
        string dir = Path.GetDirectoryName(Application.ExecutablePath), exe = Path.Combine(dir, App);
        if (!File.Exists(exe)) { MessageBox.Show("Не хватает файла " + App + ". Установите «Манпу» ещё раз.", "Манпу"); return 1; }
        var job = new Thread(delegate()
        {
            try { Read(dir); } catch (Exception) { }
            Part = 1;
            try { using (var p = Process.Start(new ProcessStartInfo(exe, Line(args)) { WorkingDirectory = dir, UseShellExecute = false })) { Pid = p.Id; Wait(p); } }
            catch (Exception e) { MessageBox.Show("«Манпу» не запустился: " + e.Message, "Манпу"); }
            Over = true;
        });
        job.Start();
        // When everything is in memory already, the program is here sooner than a picture could be seen.
        bool quiet = Environment.GetEnvironmentVariable("MANPU_QUIET") != null;
        if (!job.Join(450) && !quiet) { Application.EnableVisualStyles(); Application.Run(new Sign()); }
        job.Join();
        return 0;
    }
    static void Read(string dir)
    {
        var list = new List<FileInfo>(); long all = 0, done = 0;
        foreach (string f in first) { var i = new FileInfo(Path.Combine(dir, f)); if (i.Exists) { list.Add(i); all += i.Length; } }
        byte[] b = new byte[4 << 20];
        foreach (var f in list)
            using (var s = new FileStream(f.FullName, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1, FileOptions.SequentialScan))
                for (int n; (n = s.Read(b, 0, b.Length)) > 0;) { done += n; Part = (float)done / all; }
    }
    static void Wait(Process p)
    {
        for (var t = Stopwatch.StartNew(); t.ElapsedMilliseconds < 60000 && !p.HasExited; Thread.Sleep(60)) if (Shown(p.Id)) { Thread.Sleep(120); return; }
    }
    static bool Shown(int pid)
    {
        bool found = false;
        EnumWindows(delegate(IntPtr w, IntPtr x) { uint id; GetWindowThreadProcessId(w, out id); Rect r; if (id == pid && IsWindowVisible(w) && GetWindowRect(w, out r) && r.Right - r.Left > 300) { found = true; return false; } return true; }, IntPtr.Zero);
        return found;
    }
    // Windows splits the line by its own rules, so quotes and slashes before them are doubled.
    static string Line(string[] args)
    {
        var s = new StringBuilder();
        foreach (string a in args)
        {
            s.Append(s.Length > 0 ? " \"" : "\""); int slashes = 0;
            foreach (char c in a) { if (c == '\\') { slashes++; continue; } s.Append('\\', c == '"' ? slashes * 2 + 1 : slashes).Append(c); slashes = 0; }
            s.Append('\\', slashes * 2).Append('"');
        }
        return s.ToString();
    }
    delegate bool Each(IntPtr w, IntPtr x);
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr x);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr w, out uint id);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr w, out Rect r);
}

// The vein is drawn while the program is being read.
class Sign : Form
{
    readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer { Interval = 15 };
    readonly Stopwatch clock = Stopwatch.StartNew();
    float shown; double gone = -1;
    readonly GraphicsPath[] arcs = new GraphicsPath[4];
    readonly PointF[][] dots = new PointF[4][];
    public Sign()
    {
        FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.CenterScreen; BackColor = Color.FromArgb(7, 7, 8); ShowInTaskbar = false; TopMost = false; DoubleBuffered = true; Text = "Манпу"; Opacity = 0;
        float d; using (var g = CreateGraphics()) d = g.DpiX / 96f;
        ClientSize = new Size((int)(300 * d), (int)(300 * d));
        float[][] p = { new float[] { 19, 5, 19, 14, 14, 19, 5, 19 }, new float[] { 43, 19, 34, 19, 29, 14, 29, 5 }, new float[] { 29, 43, 29, 34, 34, 29, 43, 29 }, new float[] { 5, 29, 14, 29, 19, 34, 19, 43 } };
        for (int i = 0; i < 4; i++)
        {
            float k = ClientSize.Width / 300f * 2.5f, x = (ClientSize.Width - 48 * k) / 2, y = ClientSize.Height * 0.23f; var q = p[i];
            dots[i] = new PointF[41];
            for (int n = 0; n <= 40; n++) { float t = n / 40f, u = 1 - t; dots[i][n] = new PointF(x + k * (u * u * u * q[0] + 3 * u * u * t * q[2] + 3 * u * t * t * q[4] + t * t * t * q[6]), y + k * (u * u * u * q[1] + 3 * u * u * t * q[3] + 3 * u * t * t * q[5] + t * t * t * q[7])); }
        }
        int round = 2; try { DwmSetWindowAttribute(Handle, 33, ref round, 4); } catch (Exception) { }
        timer.Tick += delegate
        {
            shown += (Start.Part - shown) * 0.12f;
            double t = clock.Elapsed.TotalSeconds;
            if (Start.Over && gone < 0) gone = t;
            Opacity = gone < 0 ? Math.Min(1, t / 0.25) : Math.Max(0, 1 - (t - gone) / 0.22);
            if (gone >= 0 && Opacity <= 0) { timer.Stop(); Close(); return; }
            Invalidate();
        };
        timer.Start();
    }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
        float w = ClientSize.Width, unit = w / 300f, full = shown * 4;
        double t = clock.Elapsed.TotalSeconds;
        using (var path = new GraphicsPath()) { path.AddEllipse(w * 0.05f, w * -0.02f, w * 0.9f, w * 0.9f); using (var b = new PathGradientBrush(path) { CenterColor = Color.FromArgb((int)(20 + 16 * shown + 6 * Math.Sin(t * 2)), 255, 120, 150), SurroundColors = new[] { Color.Transparent } }) g.FillPath(b, path); }
        using (var dim = new Pen(Color.FromArgb(38, 246, 238, 243), 11 * unit) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
        using (var lit = new Pen(Color.FromArgb(255, 179, 197), 11 * unit) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round })
            for (int i = 0; i < 4; i++)
            {
                g.DrawLines(dim, dots[i]);
                int n = (int)Math.Round(Math.Max(0, Math.Min(1, full - i)) * 40);
                if (n > 0) { var part = new PointF[n + 1]; Array.Copy(dots[i], part, n + 1); g.DrawLines(lit, part); }
            }
        using (var f = new Font("Segoe UI Semibold", 17 * unit, GraphicsUnit.Pixel)) using (var s = new Font("Segoe UI", 12.5f * unit, GraphicsUnit.Pixel))
        using (var c = new StringFormat { Alignment = StringAlignment.Center }) using (var a = new SolidBrush(Color.FromArgb(246, 238, 243))) using (var b = new SolidBrush(Color.FromArgb(139, 133, 142)))
        {
            g.DrawString("манпу", f, a, w / 2, w * 0.73f, c);
            if (t > 1.5) g.DrawString(Start.Part < 1 ? "читаем программу с диска" : "открываем", s, b, w / 2, w * 0.825f, c);
        }
    }
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr w, int what, ref int value, int size);
}
