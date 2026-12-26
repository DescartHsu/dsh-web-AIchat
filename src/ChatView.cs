// One STA owns all WebView2 controllers. Only the DSH Host owns the input pipe.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

class ChatView {
    public class Command {
        public string id { get; set; }
        public string action { get; set; }
        public string url { get; set; }
        public string profile { get; set; }
        public string theme { get; set; }
        public int x { get; set; }
        public int y { get; set; }
        public int width { get; set; }
        public int height { get; set; }
    }

    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string className, string title);
    [StructLayout(LayoutKind.Sequential)]
    struct WindowRect { public int left, top, right, bottom; }
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out WindowRect rect);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr hwnd, ref Point point);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr hwnd, out Rectangle bounds);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd, int command);
    // Electron can paint over a WebView2 controller attached directly to its top-level HWND.
    // Keep one clipped child HWND above the renderer and give controllers local bounds.
    const int WS_CHILD = 0x40000000, WS_CLIPCHILDREN = 0x02000000, WS_CLIPSIBLINGS = 0x04000000;
    const uint SWP_NOACTIVATE = 0x0010, SWP_SHOWWINDOW = 0x0040;
    const int SW_HIDE = 0;
    static readonly NativeWindow viewport = new NativeWindow();
    static readonly JavaScriptSerializer json = new JavaScriptSerializer();
    static readonly Dictionary<string, ChatView> tabs = new Dictionary<string, ChatView>();
    static IntPtr parent;
    static CoreWebView2Environment environment;
    static ChatView active;
    static readonly Stopwatch heartbeat = Stopwatch.StartNew();
    CoreWebView2Controller controller;
    CoreWebView2 web;
    string popup = "", theme = "";
    bool loading = true, failed;

    static bool Allowed(string url) {
        Uri uri;
        return Uri.TryCreate(url, UriKind.Absolute, out uri) && uri.Scheme == "https"
            && uri.UserInfo.Length == 0 && !uri.IsLoopback;
    }

    async Task Open(Command c) {
        var options = environment.CreateCoreWebView2ControllerOptions();
        options.ProfileName = c.profile;
        controller = await environment.CreateCoreWebView2ControllerAsync(viewport.Handle, options);
        controller.IsVisible = false;
        controller.AllowExternalDrop = false;
        controller.DefaultBackgroundColor = Color.Transparent;
        web = controller.CoreWebView2;
        web.Settings.AreDevToolsEnabled = false;
        web.Settings.AreHostObjectsAllowed = false;
        web.Settings.IsWebMessageEnabled = false;
        web.Settings.IsPasswordAutosaveEnabled = false;
        web.Settings.IsGeneralAutofillEnabled = false;
        web.Settings.AreDefaultContextMenusEnabled = false;
        web.Settings.AreDefaultScriptDialogsEnabled = false;
        web.Settings.AreBrowserAcceleratorKeysEnabled = false;
        // Third-party websites cannot contact the local DSH HTTP service.
        web.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
        web.WebResourceRequested += (s, e) => {
            Uri target;
            if (Uri.TryCreate(e.Request.Uri, UriKind.Absolute, out target) &&
                (target.IsLoopback || target.IsFile)) {
                e.Response = environment.CreateWebResourceResponse(null, 403, "Forbidden", "");
            }
        };
        web.PermissionRequested += (s, e) => e.State = CoreWebView2PermissionState.Deny;
        web.DownloadStarting += (s, e) => e.Cancel = true;
        web.LaunchingExternalUriScheme += (s, e) => e.Cancel = true;
        web.NewWindowRequested += (s, e) => {
            e.Handled = true;
            if (Allowed(e.Uri)) popup = e.Uri;
        };
        web.NavigationStarting += (s, e) => {
            if (!Allowed(e.Uri)) { e.Cancel = true; return; }
            loading = true;
            failed = false;
            popup = "";
        };
        web.NavigationCompleted += (s, e) => {
            loading = false;
            failed = !e.IsSuccess && e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled;
            ApplyTheme();
        };
        web.ProcessFailed += (s, e) => {
            if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) failed = true;
            // A browser crash invalidates every controller. Drop this worker so Reopen
            // starts a new environment instead of reusing the disposed controllers.
            if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited)
                Application.ExitThread();
        };
        theme = c.theme;
        web.Navigate(c.url);
    }

    async void ApplyTheme() {
        if (String.IsNullOrEmpty(theme)) return;
        try { await web.ExecuteScriptAsync(theme); }
        catch (Exception) { /* Navigation may have replaced the document. */ }
    }

    // DSH renders About and update confirmations in a separate Electron
    // WebContentsView. The main document's elementFromPoint cannot see it.
    // Count only direct renderer siblings over our bounds, never WebView2's
    // own descendants or the Chromium compositor window.
    static bool HostOverlay(Rectangle bounds) {
        var origin = bounds.Location;
        if (!ClientToScreen(parent, ref origin)) return true;
        var screen = new Rectangle(origin, bounds.Size);
        var child = IntPtr.Zero;
        bool foundRenderer = false;
        while ((child = FindWindowEx(parent, child, "Chrome_RenderWidgetHostHWND", null)) != IntPtr.Zero) {
            WindowRect r;
            if (!IsWindowVisible(child) || !GetWindowRect(child, out r) ||
                !screen.IntersectsWith(Rectangle.FromLTRB(r.left, r.top, r.right, r.bottom))) continue;
            if (foundRenderer) return true;
            foundRenderer = true;
        }
        return false;
    }

    static Rectangle requestedBounds;
    static bool covered;
    static readonly Timer overlayTimer = new Timer { Interval = 80 };

    static void Conceal() {
        ShowWindow(viewport.Handle, SW_HIDE);
        active.controller.IsVisible = false;
    }

    static void HideActive() {
        if (active == null) return;
        overlayTimer.Stop();
        Conceal();
        active = null;
        covered = false;
    }

    void Show(Command c) {
        Rectangle client;
        if (!GetClientRect(parent, out client)) throw new InvalidOperationException();
        var bounds = Rectangle.Intersect(client, new Rectangle(c.x, c.y, c.width, c.height));
        if (bounds.Width <= 0 || bounds.Height <= 0) { HideActive(); return; }
        if (active != this) HideActive();
        active = this;
        requestedBounds = bounds;
        heartbeat.Restart();
        SyncOverlay(true);
        overlayTimer.Start();
    }

    static void SyncOverlay(bool reposition) {
        bool blocked = HostOverlay(requestedBounds);
        if (blocked) {
            if (!covered) Conceal();
            covered = true;
            return;
        }
        if (!covered && !reposition) return;
        bool restoring = covered;
        covered = false;
        var bounds = requestedBounds;
        var controller = active.controller;
        var local = new Rectangle(Point.Empty, bounds.Size);
        if (controller.Bounds != local) controller.Bounds = local;
        if (!SetWindowPos(viewport.Handle, IntPtr.Zero, bounds.X, bounds.Y, bounds.Width, bounds.Height,
            SWP_NOACTIVATE | SWP_SHOWWINDOW))
            throw new InvalidOperationException();
        controller.NotifyParentWindowPositionChanged();
        if (!controller.IsVisible) {
            controller.IsVisible = true;
            // Initialize input focus before a first click can go directly to a text field.
            // Never refocus on resize or on the periodic show heartbeat.
            if (!restoring) controller.MoveFocus(CoreWebView2MoveFocusReason.Programmatic);
        }
    }

    static async Task<object> Handle(Command c) {
        ChatView tab;
        tabs.TryGetValue(c.id, out tab);
        if (c.action == "open") {
            if (!Allowed(c.url)) throw new InvalidOperationException();
            if (tab == null) {
                tab = new ChatView();
                try { await tab.Open(c); }
                catch { if (tab.controller != null) tab.controller.Close(); throw; }
                tabs.Add(c.id, tab);
            }
        } else if (tab == null) {
            return new { ok = c.action == "close" || c.action == "hide" };
        }
        switch (c.action) {
            case "show": tab.Show(c); break;
            case "hide":
                if (tab == active) HideActive();
                break;
            case "close":
                if (tab == active) HideActive();
                tabs.Remove(c.id);
                tab.controller.Close();
                return new { ok = true };
            case "theme": tab.theme = c.theme; tab.ApplyTheme(); break;
            case "back": if (tab.web.CanGoBack) tab.web.GoBack(); break;
            case "forward": if (tab.web.CanGoForward) tab.web.GoForward(); break;
            case "reload": tab.web.Reload(); break;
            case "dismiss": tab.popup = ""; break;
            case "url":
                if (!Allowed(c.url)) throw new InvalidOperationException();
                tab.web.Navigate(c.url);
                break;
        }
        return new { ok = true, loading = tab.loading, failed = tab.failed, popup = tab.popup, url = tab.web.Source,
            visible = tab == active && IsWindowVisible(viewport.Handle) && tab.controller.IsVisible };
    }

    static async void Run(string[] args) {
        try {
            var owner = Process.GetProcessById(int.Parse(args[0]));
            if (!String.Equals(owner.MainModule.FileName, args[1], StringComparison.OrdinalIgnoreCase)) return;
            for (int attempt = 0; attempt < 50; attempt++) {
                owner.Refresh();
                parent = owner.MainWindowHandle;
                if (parent != IntPtr.Zero) break;
                await Task.Delay(100);
            }
            if (parent == IntPtr.Zero) return;
            viewport.CreateHandle(new CreateParams {
                Parent = parent, Style = WS_CHILD | WS_CLIPCHILDREN | WS_CLIPSIBLINGS
            });
            environment = await CoreWebView2Environment.CreateAsync(null, args[2]);
            using (overlayTimer)
            using (var timer = new Timer { Interval = 1000 }) {
                overlayTimer.Tick += (s, e) => {
                    if (active == null) return;
                    try { SyncOverlay(false); }
                    catch (Exception) { HideActive(); }
                };
                timer.Tick += (s, e) => {
                    if (owner.HasExited || !IsWindow(parent)) { Application.ExitThread(); return; }
                    if (heartbeat.ElapsedMilliseconds > 5000) HideActive();
                };
                timer.Start();
                using (var input = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8)) {
                    string line;
                    while ((line = await input.ReadLineAsync()) != null) {
                        try { Console.WriteLine(json.Serialize(await Handle(json.Deserialize<Command>(line)))); }
                        catch (Exception) { Console.WriteLine("{\"ok\":false}"); }
                    }
                }
            }
        } catch (Exception) { Environment.ExitCode = 1; }
        finally {
            foreach (var tab in tabs.Values) tab.controller.Close();
            if (viewport.Handle != IntPtr.Zero) viewport.DestroyHandle();
            Application.ExitThread();
        }
    }

    [STAThread]
    static void Main(string[] args) {
        SetProcessDpiAwarenessContext(new IntPtr(-4));
        Console.OutputEncoding = new UTF8Encoding(false);
        Application.EnableVisualStyles();
        using (var queue = new Control()) {
            queue.CreateControl();
            queue.BeginInvoke(new Action(() => Run(args)));
            Application.Run();
        }
    }
}
