// Busy Link — the window and the dot by the clock.
// The copying itself is done by busy-link.exe, which Windows starts in the background (task "Busy Link").
// This program only shows it: a coloured dot (green synced, amber late or copying, red stopped/failed, grey paused
// or not set up), a Windows pop-up when it turns red, a right-click menu, and the Busy Link window.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Runtime.InteropServices;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace BusyLink
{
    static class Program
    {
        [STAThread]
        static void Main(string[] args)
        {
            bool first;
            using (var mutex = new Mutex(true, @"Local\BusyLinkTray", out first))
            {
                var openSignal = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\BusyLinkOpen");
                if (!first) { openSignal.Set(); return; }   // already running: just open its window
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new Tray(Array.IndexOf(args, "--open") >= 0, openSignal));
            }
        }
    }

    enum Look { Starting, Green, Amber, Red, Grey }

    sealed class Status
    {
        public Look Look = Look.Starting;
        public string Head = "Starting…";
        public string Detail = "";
        public bool Up, Ready, Running, Paused;
    }

    sealed class Api
    {
        public const string Origin = "http://127.0.0.1:47821";
        static readonly string TokenFile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "BusyLink", "ui.token");
        readonly HttpClient http = new HttpClient { Timeout = TimeSpan.FromSeconds(6) };
        readonly JavaScriptSerializer json = new JavaScriptSerializer();

        public string Token()
        {
            try { return File.ReadAllText(TokenFile).Trim(); } catch { return ""; }
        }

        public async Task<Dictionary<string, object>> Get(string path)
        {
            var req = new HttpRequestMessage(HttpMethod.Get, Origin + path);
            req.Headers.Add("X-BL-Token", Token());
            var res = await http.SendAsync(req).ConfigureAwait(false);
            var text = await res.Content.ReadAsStringAsync().ConfigureAwait(false);
            if (!res.IsSuccessStatusCode) throw new Exception("HTTP " + (int)res.StatusCode);
            return json.Deserialize<Dictionary<string, object>>(text);
        }

        public async Task Post(string path, string body)
        {
            var req = new HttpRequestMessage(HttpMethod.Post, Origin + path) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
            req.Headers.Add("X-BL-Token", Token());
            (await http.SendAsync(req).ConfigureAwait(false)).Dispose();
        }
    }

    sealed class Tray : ApplicationContext
    {
        readonly Api api = new Api();
        readonly NotifyIcon icon;
        readonly ToolStripMenuItem miOpen, miSync, miPause;
        readonly System.Windows.Forms.Timer timer;
        readonly SynchronizationContext ui;
        readonly DateTime started = DateTime.Now;
        readonly Dictionary<Look, Icon> icons = new Dictionary<Look, Icon>();
        Status last = new Status();
        bool wasRed;
        MainWindow window;
        PrintAgent printer;
        System.Windows.Forms.Timer printTimer;

        public Tray(bool openNow, EventWaitHandle openSignal)
        {
            ui = SynchronizationContext.Current ?? new WindowsFormsSynchronizationContext();
            var menu = new ContextMenuStrip();
            miOpen = new ToolStripMenuItem("Open Busy Link", null, (s, e) => OpenWindow()) { Font = new Font(SystemFonts.MenuFont, FontStyle.Bold) };
            miSync = new ToolStripMenuItem("Sync now", null, async (s, e) => { await Safe(() => api.Post("/api/sync-now", "{}")); await Poll(); });
            miPause = new ToolStripMenuItem("Pause for 1 hour", null, async (s, e) => { await Safe(() => api.Post("/api/pause", last.Paused ? "{\"minutes\":0}" : "{\"minutes\":60}")); await Poll(); });
            menu.Items.AddRange(new ToolStripItem[] { miOpen, new ToolStripSeparator(), miSync, miPause, new ToolStripSeparator(),
                new ToolStripMenuItem("Close this icon (copying carries on)", null, (s, e) => ExitThread()) });
            icon = new NotifyIcon { Icon = IconFor(Look.Starting), Text = "Busy Link", Visible = true, ContextMenuStrip = menu };
            icon.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) OpenWindow(); };
            icon.BalloonTipClicked += (s, e) => OpenWindow();

            timer = new System.Windows.Forms.Timer { Interval = 15000 };
            timer.Tick += async (s, e) => await Poll();
            timer.Start();
            var _ = Poll();
            printer = new PrintAgent(api);
            printTimer = new System.Windows.Forms.Timer { Interval = 4000 };
            printTimer.Tick += async (s, e) => await printer.Tick();
            printTimer.Start();

            // a second start of BusyLink.exe (shortcut, Start menu) asks this one to open the window
            var t = new Thread(() => { while (true) { openSignal.WaitOne(); ui.Post(_ => OpenWindow(), null); } }) { IsBackground = true };
            t.Start();
            if (openNow) OpenWindow();
        }

        static async Task Safe(Func<Task> f) { try { await f(); } catch { /* the dot shows the problem */ } }

        async Task Poll()
        {
            Status s;
            try { s = Read(await api.Get("/api/status")); }
            catch
            {
                s = new Status();
                bool early = (DateTime.Now - started).TotalMinutes < 3;   // Windows starts the copy a minute after start-up
                s.Look = early ? Look.Starting : Look.Red;
                s.Head = early ? "Starting…" : "Busy Link is not running";
                s.Detail = early ? "" : "Windows starts it again within 5 minutes. If it stays red, restart the computer.";
            }
            Show(s);
        }

        static string Ago(DateTime t)
        {
            var m = (DateTime.Now - t).TotalMinutes;
            if (m < 1) return "just now";
            if (m < 60) return (int)m + " min ago";
            if (m < 48 * 60) return (int)(m / 60) + " h ago";
            return t.ToString("d MMM, h:mm tt");
        }

        static DateTime? When(Dictionary<string, object> d, string k)
        {
            object v; DateTime t;
            if (d != null && d.TryGetValue(k, out v) && v is string && DateTime.TryParse((string)v, null, System.Globalization.DateTimeStyles.RoundtripKind, out t)) return t.ToLocalTime();
            return null;
        }

        static Status Read(Dictionary<string, object> d)
        {
            var s = new Status { Up = true };
            object v;
            s.Ready = d.TryGetValue("ready", out v) && v is bool && (bool)v;
            s.Running = d.TryGetValue("running", out v) && v is bool && (bool)v;
            var paused = When(d, "pausedUntil"); s.Paused = paused.HasValue;
            var lastOk = When(d, "lastOkAt");
            Dictionary<string, object> st = null;
            if (d.TryGetValue("status", out v)) st = v as Dictionary<string, object>;
            bool failed = st != null && st.TryGetValue("ok", out v) && v is bool && !(bool)v;
            string err = failed && st.TryGetValue("error", out v) ? Convert.ToString(v) : "";

            if (!s.Ready) { s.Look = Look.Grey; s.Head = "Not set up yet"; s.Detail = "Open Busy Link to connect it to Busy."; return s; }
            if (s.Paused) { s.Look = Look.Grey; s.Head = "Paused"; s.Detail = "Starts again at " + paused.Value.ToString("h:mm tt") + "."; return s; }
            if (failed) { s.Look = Look.Red; s.Head = "Last copy failed"; s.Detail = err; return s; }
            if (s.Running) { s.Look = Look.Amber; s.Head = "Copying now…"; s.Detail = "Sending the latest changes from Busy."; return s; }
            if (!lastOk.HasValue) { s.Look = Look.Amber; s.Head = "Waiting for the first copy"; return s; }
            var age = (DateTime.Now - lastOk.Value).TotalMinutes;
            if (age > 180) { s.Look = Look.Red; s.Head = "Not synced for a while"; s.Detail = "Last copy " + Ago(lastOk.Value) + "."; return s; }
            if (age > 60) { s.Look = Look.Amber; s.Head = "Running late"; s.Detail = "Last copy " + Ago(lastOk.Value) + "."; return s; }
            s.Look = Look.Green; s.Head = "All synced"; s.Detail = "Last copy " + Ago(lastOk.Value) + ".";
            return s;
        }

        void Show(Status s)
        {
            last = s;
            icon.Icon = IconFor(s.Look);
            var tip = "Busy Link · " + s.Head + (s.Look == Look.Green ? " · " + s.Detail.Replace("Last copy ", "").TrimEnd('.') : "");
            icon.Text = tip.Length > 63 ? tip.Substring(0, 62) + "…" : tip;   // Windows allows 63 characters
            miSync.Enabled = s.Up && s.Ready && !s.Running;
            miPause.Enabled = s.Up && s.Ready;
            miPause.Text = s.Paused ? "Resume now" : "Pause for 1 hour";
            // one Windows pop-up each time it turns red (not again until it has been fine in between)
            if (s.Look == Look.Red && !wasRed)
                icon.ShowBalloonTip(15000, "Busy Link: " + s.Head, string.IsNullOrEmpty(s.Detail) ? "Busy data is not reaching the app." : s.Detail, ToolTipIcon.Warning);
            if (s.Look == Look.Red) wasRed = true; else if (s.Look == Look.Green) wasRed = false;
            if (window != null && !window.IsDisposed) window.EngineUp(s.Up, s.Look == Look.Red);
        }

        // The app icon with a coloured dot in the bottom-right corner.
        Icon IconFor(Look look)
        {
            Icon ic;
            if (icons.TryGetValue(look, out ic)) return ic;
            int size = Math.Max(16, SystemInformation.SmallIconSize.Width);   // 16 at 100%, 20 at 125%, 24 at 150%…
            using (var baseIcon = new Icon(typeof(Program).Assembly.GetManifestResourceStream("busylink.ico"), size, size))
            using (var bmp = new Bitmap(size, size))
            {
                using (var g = Graphics.FromImage(bmp))
                {
                    g.SmoothingMode = SmoothingMode.AntiAlias;
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.DrawIcon(baseIcon, new Rectangle(0, 0, size, size));
                    Color c;
                    switch (look)
                    {
                        case Look.Green: c = Color.FromArgb(29, 158, 117); break;
                        case Look.Amber: c = Color.FromArgb(224, 128, 31); break;
                        case Look.Red: c = Color.FromArgb(226, 75, 74); break;
                        default: c = Color.FromArgb(150, 160, 156); break;
                    }
                    float d = size * 0.5f, x = size - d, y = size - d;
                    using (var ring = new SolidBrush(Color.White)) g.FillEllipse(ring, x - size * 0.04f, y - size * 0.04f, d + size * 0.04f, d + size * 0.04f);
                    using (var dot = new SolidBrush(c)) g.FillEllipse(dot, x + size * 0.02f, y + size * 0.02f, d - size * 0.08f, d - size * 0.08f);
                }
                ic = Icon.FromHandle(bmp.GetHicon());
            }
            icons[look] = ic;
            return ic;
        }

        void OpenWindow()
        {
            if (window == null || window.IsDisposed) window = new MainWindow(api);
            window.EngineUp(last.Up, last.Look == Look.Red);
            window.Show();
            if (window.WindowState == FormWindowState.Minimized) window.WindowState = FormWindowState.Normal;
            window.Activate();
        }

        protected override void ExitThreadCore()
        {
            timer.Stop();
            icon.Visible = false;
            icon.Dispose();
            if (window != null && !window.IsDisposed) { window.Quitting = true; window.Close(); }
            base.ExitThreadCore();
        }
    }

    sealed class MainWindow : Form
    {
        readonly Api api;
        readonly WebView2 web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(11, 74, 67) };
        readonly Panel down = new Panel { Dock = DockStyle.Fill, BackColor = Color.FromArgb(11, 74, 67), Visible = false };
        readonly Label downText = new Label { AutoSize = false, Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Segoe UI Semibold", 15f), ForeColor = Color.White };
        bool ready, loaded;
        readonly double scale = 1.0;
        public bool Quitting;

        [DllImport("user32.dll")] static extern bool ReleaseCapture();
        [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int msg, int w, int l);
        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int val, int size);

        public MainWindow(Api api)
        {
            this.api = api;
            Text = "Busy Link";
            Icon = new Icon(typeof(Program).Assembly.GetManifestResourceStream("busylink.ico"));
            // our own title bar is drawn by the page; the window itself has no Windows frame and a fixed size
            FormBorderStyle = FormBorderStyle.None;
            MaximizeBox = false;
            // fixed 1100 x 720; on a smaller screen everything is shrunk to fit, never cut off
            var wa = Screen.PrimaryScreen.WorkingArea;          // real pixels (the program is DPI aware)
            double dpi = 1.0;
            using (var g = Graphics.FromHwnd(IntPtr.Zero)) dpi = g.DpiX / 96.0;   // 1.25 at 125%, 1.5 at 150%
            scale = Math.Min(1.0, Math.Min((wa.Width - 16) / (1100.0 * dpi), (wa.Height - 16) / (720.0 * dpi)));
            ClientSize = new Size((int)Math.Round(1100 * dpi * scale), (int)Math.Round(720 * dpi * scale));
            MinimumSize = MaximumSize = Size;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(11, 74, 67);
            AutoScaleMode = AutoScaleMode.None;
            downText.Text = "Starting Busy Link…\r\n\r\nWindows starts it a minute after the computer starts.";
            down.Controls.Add(downText);
            // a plain title bar for the "starting" screen (the page draws its own once it loads)
            var bar = new Panel { Dock = DockStyle.Top, Height = (int)(40 * dpi), BackColor = Color.FromArgb(8, 58, 52) };
            var title = new Label { Text = "Busy Link", ForeColor = Color.White, Font = new Font("Segoe UI Semibold", 10f), AutoSize = false, Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleLeft, Padding = new Padding(14, 0, 0, 0) };
            var x = new Button { Text = "✕", Dock = DockStyle.Right, Width = (int)(46 * dpi), FlatStyle = FlatStyle.Flat, ForeColor = Color.FromArgb(188, 211, 206), BackColor = Color.FromArgb(8, 58, 52), TabStop = false };
            x.FlatAppearance.BorderSize = 0; x.FlatAppearance.MouseOverBackColor = Color.FromArgb(196, 43, 28);
            x.Click += (s, e) => Hide();
            MouseEventHandler drag = (s, e) => { if (e.Button == MouseButtons.Left) { ReleaseCapture(); SendMessage(Handle, 0xA1, 2, 0); } };
            title.MouseDown += drag; bar.MouseDown += drag;
            bar.Controls.Add(title); bar.Controls.Add(x);
            down.Controls.Add(bar);
            Controls.Add(web);
            Controls.Add(down);
            Load += async (s, e) => await Init();
        }

        // drop shadow + a normal taskbar entry for a frameless window
        protected override CreateParams CreateParams
        {
            get
            {
                var cp = base.CreateParams;
                cp.ClassStyle |= 0x20000;          // CS_DROPSHADOW
                cp.Style |= 0x20000;               // WS_MINIMIZEBOX, so the taskbar button minimises it
                return cp;
            }
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            try { int round = 2; DwmSetWindowAttribute(Handle, 33, ref round, 4); } catch { }   // Windows 11 rounded corners
        }

        async Task Init()
        {
            try
            {
                var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BusyLink", "WebView2");
                var env = await CoreWebView2Environment.CreateAsync(null, folder);
                await web.EnsureCoreWebView2Async(env);
                if (scale < 1.0) web.ZoomFactor = scale;
                var cs = web.CoreWebView2.Settings;
                cs.AreDevToolsEnabled = false;
                cs.AreDefaultContextMenusEnabled = false;
                cs.IsStatusBarEnabled = false;
                cs.IsZoomControlEnabled = false;
                cs.AreBrowserAcceleratorKeysEnabled = false;
                cs.IsSwipeNavigationEnabled = false;
                try { cs.IsNonClientRegionSupportEnabled = true; } catch { }   // lets the page's title bar move the window
                web.CoreWebView2.NavigationStarting += (s, e) =>
                {
                    if (!e.Uri.StartsWith(Api.Origin + "/", StringComparison.OrdinalIgnoreCase))
                    {
                        e.Cancel = true;
                        try { Process.Start(new ProcessStartInfo(e.Uri) { UseShellExecute = true }); } catch { }
                    }
                };
                web.CoreWebView2.NewWindowRequested += (s, e) => { e.Handled = true; try { Process.Start(new ProcessStartInfo(e.Uri) { UseShellExecute = true }); } catch { } };
                web.CoreWebView2.NavigationCompleted += (s, e) => { loaded = e.IsSuccess; if (!e.IsSuccess) EngineUp(false); };
                web.CoreWebView2.WebMessageReceived += (s, e) => OnPageMessage(e.TryGetWebMessageAsString());
                ready = true;
                Go();
            }
            catch (WebView2RuntimeNotFoundException)
            {
                down.Visible = true;
                downText.Text = "This computer needs Microsoft Edge WebView2 to show the Busy Link window.\r\n\r\nThe screen opens in your browser for now.";
                OpenInBrowser();
            }
            catch (Exception ex)
            {
                down.Visible = true;
                downText.Text = "Busy Link window could not start: " + ex.Message;
            }
        }

        // messages from the page: its own title bar buttons, dragging, and the Browse button
        void OnPageMessage(string m)
        {
            switch (m)
            {
                case "min": WindowState = FormWindowState.Minimized; break;
                case "close": Hide(); break;
                case "drag": ReleaseCapture(); SendMessage(Handle, 0xA1, 2, 0); break;   // WM_NCLBUTTONDOWN, HTCAPTION
                case "printers":
                    var names = new List<string>();
                    foreach (string n in System.Drawing.Printing.PrinterSettings.InstalledPrinters) names.Add(n);
                    web.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new Dictionary<string, object> { { "type", "printers" }, { "names", names } }));
                    break;
                case "browse":
                    using (var d = new FolderBrowserDialog { Description = "Pick Busy's data folder (it has folders like COMP0001 inside)", ShowNewFolderButton = false })
                    {
                        if (Directory.Exists(@"C:\BusyWin\DATA")) d.SelectedPath = @"C:\BusyWin\DATA";
                        if (d.ShowDialog(this) == DialogResult.OK)
                            web.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new Dictionary<string, string> { { "type", "browsed" }, { "path", d.SelectedPath } }));
                    }
                    break;
            }
        }

        void Go()
        {
            if (!ready) return;
            web.CoreWebView2.Navigate(Api.Origin + "/#t=" + api.Token());
        }

        void OpenInBrowser()
        {
            try { Process.Start(new ProcessStartInfo(Api.Origin + "/#t=" + api.Token()) { UseShellExecute = true }); } catch { }
        }

        // the tray tells the window whether the background copy answers
        public void EngineUp(bool up, bool stopped = false)
        {
            if (!up) { down.Visible = true; down.BringToFront(); downText.Text = stopped
                ? "Busy Link has stopped.\r\n\r\nWindows starts it again within 5 minutes.\r\nIf this screen stays, restart the computer."
                : "Starting Busy Link…\r\n\r\nWindows starts it a minute after the computer starts."; return; }
            if (down.Visible && ready) { down.Visible = false; if (!loaded) Go(); }
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            // closing the window only hides it; the dot by the clock stays
            if (!Quitting && e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Hide(); return; }
            base.OnFormClosing(e);
        }
    }

    // Prints what phones send: the invoice page (silently, on the chosen Windows printer) and raw tag commands.
    // Busy Link (busy-link.exe) fetches the job from the server; this program only does the Windows printing.
    sealed class PrintAgent
    {
        readonly Api api;
        readonly JavaScriptSerializer json = new JavaScriptSerializer();
        bool busy;
        Form host; WebView2 view; CoreWebView2Environment env;

        public PrintAgent(Api api) { this.api = api; }

        public async Task Tick()
        {
            if (busy) return; busy = true;
            try
            {
                Dictionary<string, object> r;
                try { r = await api.Get("/api/print/next"); } catch { return; }
                object jv; if (!r.TryGetValue("job", out jv) || !(jv is Dictionary<string, object>)) return;
                var job = (Dictionary<string, object>)jv;
                string type = Str(job, "type"), name = Str(job, "printer"); long id = Convert.ToInt64(job.ContainsKey("id") ? job["id"] : 0);
                string error = null;
                try
                {
                    if (type == "html") error = await PrintHtml(Str(job, "html"), name);
                    else if (type == "raw") RawPrinter.Send(name, Convert.FromBase64String(Str(job, "raw")));
                    else error = "Unknown job";
                }
                catch (Exception e) { error = e.Message; }
                await Safe(() => api.Post("/api/print/done", json.Serialize(new Dictionary<string, object> { { "id", id }, { "ok", error == null }, { "error", error } })));
            }
            finally { busy = false; }
        }

        static string Str(Dictionary<string, object> d, string k) { object v; return d.TryGetValue(k, out v) && v != null ? Convert.ToString(v) : ""; }
        static async Task Safe(Func<Task> f) { try { await f(); } catch { } }

        async Task<string> PrintHtml(string html, string printerName)
        {
            if (host == null)
            {
                // an invisible window off screen holds the page while it prints
                host = new Form { ShowInTaskbar = false, FormBorderStyle = FormBorderStyle.None, StartPosition = FormStartPosition.Manual,
                    Location = new Point(-32000, -32000), Size = new Size(420, 900), Opacity = 0 };
                view = new WebView2 { Dock = DockStyle.Fill };
                host.Controls.Add(view);
                host.Show(); host.Hide();
                var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BusyLink", "WebView2Print");
                env = await CoreWebView2Environment.CreateAsync(null, folder);
                await view.EnsureCoreWebView2Async(env);
            }
            var done = new TaskCompletionSource<bool>();
            EventHandler<CoreWebView2NavigationCompletedEventArgs> h = null;
            h = (s, e) => { view.CoreWebView2.NavigationCompleted -= h; done.TrySetResult(e.IsSuccess); };
            view.CoreWebView2.NavigationCompleted += h;
            view.CoreWebView2.NavigateToString(html);
            if (await Task.WhenAny(done.Task, Task.Delay(15000)) != done.Task || !done.Task.Result) return "The invoice page did not load";
            await Task.Delay(300);   // fonts settle
            var ps = env.CreatePrintSettings();
            ps.PrinterName = printerName;
            ps.ShouldPrintBackgrounds = true;
            ps.ShouldPrintHeaderAndFooter = false;
            ps.MarginTop = ps.MarginBottom = ps.MarginLeft = ps.MarginRight = 0.15;
            var status = await view.CoreWebView2.PrintAsync(ps);
            if (status == CoreWebView2PrintStatus.Succeeded) return null;
            return status == CoreWebView2PrintStatus.PrinterUnavailable ? "Printer \"" + printerName + "\" is not available" : "Windows could not print";
        }
    }

    // Sends bytes straight to a Windows printer (no driver formatting): used for TSPL tag commands.
    static class RawPrinter
    {
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        class DOCINFO { public string pDocName; public string pOutputFile; public string pDataType; }
        [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool OpenPrinter(string name, out IntPtr h, IntPtr d);
        [DllImport("winspool.drv", SetLastError = true)] static extern bool ClosePrinter(IntPtr h);
        [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] static extern int StartDocPrinter(IntPtr h, int level, [In] DOCINFO di);
        [DllImport("winspool.drv", SetLastError = true)] static extern bool EndDocPrinter(IntPtr h);
        [DllImport("winspool.drv", SetLastError = true)] static extern bool StartPagePrinter(IntPtr h);
        [DllImport("winspool.drv", SetLastError = true)] static extern bool EndPagePrinter(IntPtr h);
        [DllImport("winspool.drv", SetLastError = true)] static extern bool WritePrinter(IntPtr h, IntPtr buf, int count, out int written);

        public static void Send(string printer, byte[] data)
        {
            IntPtr h;
            if (!OpenPrinter(printer, out h, IntPtr.Zero)) throw new Exception("Tag printer \"" + printer + "\" not found");
            try
            {
                if (StartDocPrinter(h, 1, new DOCINFO { pDocName = "Busy Link tags", pDataType = "RAW" }) == 0) throw new Exception("Tag printer refused the job");
                StartPagePrinter(h);
                var p = Marshal.AllocHGlobal(data.Length);
                try { Marshal.Copy(data, 0, p, data.Length); int w; if (!WritePrinter(h, p, data.Length, out w)) throw new Exception("Could not send to the tag printer"); }
                finally { Marshal.FreeHGlobal(p); }
                EndPagePrinter(h); EndDocPrinter(h);
            }
            finally { ClosePrinter(h); }
        }
    }
}
