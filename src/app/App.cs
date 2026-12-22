// Palworld Skin Maker: the program window. It starts SkinMakerEngine.exe (the engine) hidden, shows its pages in a
// WebView2 control and stops it on close. Built by build.js with the C# compiler that comes with Windows (C# 5).
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

[assembly:AssemblyTitle("Palworld Skin Maker")]
[assembly:AssemblyProduct("Palworld Skin Maker")]
[assembly:AssemblyVersion("2.3.3.0")]
[assembly:AssemblyFileVersion("2.3.3.0")]

// ---- the few WebView2 COM interfaces used; unused slots only keep the order ----
[StructLayout(LayoutKind.Sequential)]
struct RECT { public int l, t, r, b; }

[ComImport, Guid("b96d755e-0319-4e92-a296-23436f46a1fc"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IEnv { void CreateController(IntPtr hwnd, IControllerDone done); }

[ComImport, Guid("4d00c0d1-9434-4eb6-8078-8697a560334f"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IController {
    void a1();
    void putVisible(int v);
    void a3();
    void putBounds(RECT r);
    void a5();
    void a6();
    void a7();
    void a8();
    void a9();
    void MoveFocus(int reason);
    void b1();
    void b2();
    void b3();
    void b4();
    void b5();
    void b6();
    void b7();
    void b8();
    void b9();
    void c1();
    void ParentMoved();
    void Close();
    void getWebView(out IWeb w);
}

[ComImport, Guid("76eceacb-0462-4d94-ac83-423a6793775e"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IWeb {
    void getSettings(out ISettings s);
    void a2();
    void Navigate([MarshalAs(UnmanagedType.LPWStr)] string url);
    void a4();
    void a5();
    void a6();
    void a7();
    void a8();
    void a9();
    void b1();
    void b2();
    void b3();
    void b4();
    void b5();
    void b6();
    void b7();
    void b8();
    void b9();
    void addDialog(IDialogHandler h, out long token);
    void c2();
    void c3();
    void c4();
    void c5();
    void c6();
    void c7();
    void c8();
    void Execute([MarshalAs(UnmanagedType.LPWStr)] string js, IScriptDone done);
}

[ComImport, Guid("e562e4f0-d7fa-43ac-8d71-c05150499f00"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISettings {
    void a1();
    void a2();
    void a3();
    void a4();
    void a5();
    void putDialogs(int v);
    void a7();
    void putStatusBar(int v);
    void a9();
    void putDevTools(int v);
    void b2();
    void putMenus(int v);
}

[ComImport, Guid("fdb5ab74-af33-4854-84f0-0a631deb5eba"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISettings3 {
    void a1();
    void a2();
    void a3();
    void a4();
    void a5();
    void a6();
    void a7();
    void a8();
    void a9();
    void b1();
    void b2();
    void b3();
    void b4();
    void b5();
    void b6();
    void b7();
    void b8();
    void b9();
    void c1();
    void c2();
    void c3();
    void putKeys(int v);
}

[ComImport, Guid("4e8a3389-c9d8-4bd2-b6b5-124fee6cc14d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IEnvDone { [PreserveSig] int Invoke(int hr, IEnv env); }

[ComImport, Guid("6c4819f3-c9b7-4260-8127-c9f5bde7f68c"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IControllerDone { [PreserveSig] int Invoke(int hr, IController c); }

[ComImport, Guid("49511172-cc67-4bca-9923-137112f4c4cc"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IScriptDone { [PreserveSig] int Invoke(int hr, [MarshalAs(UnmanagedType.LPWStr)] string json); }

[ComImport, Guid("ef381bf9-afa8-4e37-91c4-8ac48524bdfb"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDialogHandler { [PreserveSig] int Invoke(IWeb w, IDialogArgs a); }

[ComImport, Guid("7390bb70-abe0-4843-9529-f143b31b03d6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDialogArgs {
    void a1();
    void getKind(out int k);
    void getMessage([MarshalAs(UnmanagedType.LPWStr)] out string m);
    void Accept();
    void a5();
    void a6();
    void putResult([MarshalAs(UnmanagedType.LPWStr)] string s);
    void GetDeferral(out IDeferral d);
}

[ComImport, Guid("c10e7f7b-b585-46f0-a623-8befbf3e4ee0"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDeferral { void Complete(); }

// ---- the Windows folder chooser; .NET's own one is an old tree without an address bar ----
[ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IShellItem {
    void a1();
    void a2();
    void GetDisplayName(uint kind, [MarshalAs(UnmanagedType.LPWStr)] out string name);
}

[ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IFileDialog {
    [PreserveSig] int Show(IntPtr owner);
    void a2();
    void a3();
    void a4();
    void a5();
    void a6();
    void SetOptions(uint o);
    void GetOptions(out uint o);
    void a9();
    void SetFolder(IShellItem i);
    void b2();
    void b3();
    void b4();
    void b5();
    void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string t);
    void b7();
    void b8();
    void GetResult(out IShellItem i);
}

[ComImport, Guid("dc1c5a9c-e88a-4dde-a5a1-60f82a20aef7")]
class FileOpenDialog { }

class EnvDone : IEnvDone {
    public Action<int, IEnv> f;
    public int Invoke(int hr, IEnv e) {
        f(hr, e);
        return 0;
    }
}

class ControllerDone : IControllerDone {
    public Action<int, IController> f;
    public int Invoke(int hr, IController c) {
        f(hr, c);
        return 0;
    }
}

class ScriptDone : IScriptDone {
    public Action<int, string> f;
    public int Invoke(int hr, string j) {
        f(hr, j);
        return 0;
    }
}

class DialogHandler : IDialogHandler {
    public Action<IDialogArgs> f;
    public int Invoke(IWeb w, IDialogArgs a) {
        f(a);
        return 0;
    }
}

class MainForm : Form {
    const string Name_ = "Palworld Skin Maker";
    [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr LoadLibrary(string p);
    [DllImport("WebView2Loader.dll", CharSet = CharSet.Unicode)]
    static extern int CreateCoreWebView2EnvironmentWithOptions(string exeDir, string dataDir, IntPtr options,
        IEnvDone done);
    [DllImport("dwmapi")]
    static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int n);
    [DllImport("user32")]
    static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32")]
    static extern bool ShowWindow(IntPtr h, int c);
    [DllImport("user32")]
    static extern bool IsIconic(IntPtr h);

    [DllImport("shell32", CharSet = CharSet.Unicode)]
    static extern int SHCreateItemFromParsingName(string path, IntPtr ctx, [In] ref Guid id, out IShellItem item);

    readonly string home = AppDomain.CurrentDomain.BaseDirectory, data;
    Process engine;
    IController ctl;
    IWeb web;
    Label note;
    string url;
    bool closing, asking, small;
    readonly StringBuilder log = new StringBuilder();
    EnvDone k1;
    ControllerDone k2;
    DialogHandler k3;
    ScriptDone k4;
    System.Windows.Forms.Timer wait;

    MainForm() {
        data = Path.Combine(home, "app-data");
        Text = Name_;
        BackColor = Color.FromArgb(20, 22, 31);
        ForeColor = Color.FromArgb(154, 160, 191);
        MinimumSize = new Size(900, 600);
        Size = new Size(1400, 880);
        StartPosition = FormStartPosition.CenterScreen;
        WindowState = FormWindowState.Maximized;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        note = new Label {
            Dock = DockStyle.Fill,
            TextAlign = ContentAlignment.MiddleCenter,
            Text = "Starting…",
            Font = new Font("Segoe UI", 11)
        };
        Controls.Add(note);
        LoadPlace();
    }

    string PlaceFile {
        get { return Path.Combine(data, "window.txt"); }
    }

    void LoadPlace() {
        try {
            var p = Array.ConvertAll(File.ReadAllText(PlaceFile).Split(','), int.Parse);
            var r = new Rectangle(p[1], p[2], p[3], p[4]);
            bool on = false;
            foreach (var s in Screen.AllScreens) {
                var i = Rectangle.Intersect(s.WorkingArea, r);
                if (i.Width > 200 && i.Height > 150) on = true;
            }
            if (!on) return;
            StartPosition = FormStartPosition.Manual;
            WindowState = FormWindowState.Normal;
            Bounds = r;
            if (p[0] == 1) WindowState = FormWindowState.Maximized;
        } catch { }
    }

    void SavePlace() {
        try {
            var r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            File.WriteAllText(PlaceFile, (WindowState == FormWindowState.Maximized ? 1 : 0) + "," + r.X + ","
                + r.Y + "," + r.Width + "," + r.Height);
        } catch { }
    }

    protected override void OnHandleCreated(EventArgs e) {
        base.OnHandleCreated(e);
        int on = 1;
        try { DwmSetWindowAttribute(Handle, 20, ref on, 4); }
        catch { }
    }

    protected override void OnShown(EventArgs e) {
        base.OnShown(e);
        try {
            Directory.CreateDirectory(data);
            StartEngine();
            StartView();
        } catch (Exception x) { Fail(x.Message); }
    }

    void Fail(string m) {
        if (closing) return;
        closing = true;
        MessageBox.Show(this, m, Name_, MessageBoxButtons.OK, MessageBoxIcon.Error);
        Close();
    }

    void Ui(Action a) {
        try { if (IsHandleCreated && !IsDisposed) BeginInvoke(a); }
        catch (InvalidOperationException) { }
    }

    void StartEngine() {
        var exe = Path.Combine(home, "SkinMakerEngine.exe");
        if (!File.Exists(exe)) throw new Exception("SkinMakerEngine.exe is missing. It must be in the same folder as this program:\n"
            + home);
        var s = new ProcessStartInfo(exe, "gui --no-open") {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            WorkingDirectory = home,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8
        };
        s.EnvironmentVariables["SKINMAKER_APP"] = "1";
        engine = new Process { StartInfo = s, EnableRaisingEvents = true };
        DataReceivedEventHandler got = (o, a) => {
            if (a.Data == null || a.Data.Contains("ExperimentalWarning")
                || a.Data.Contains("--trace-warnings")) return;
            lock (log) { if (log.Length < 20000) log.AppendLine(a.Data); }
            var m = Regex.Match(a.Data, @"http://127\.0\.0\.1:\d+/\?t=[0-9a-f]+");
            if (m.Success) Ui(() => {
                if (url == null) {
                    url = m.Value;
                    Go();
                }
                lock (log) log.Length = 0;
            });
        };
        engine.OutputDataReceived += got;
        engine.ErrorDataReceived += got;
        engine.Exited += (o, a) => Ui(() => {
            string t;
            lock (log) t = log.ToString();
            Fail("Skin Maker's engine stopped.\n\n" + (t.Length > 800 ? t.Substring(t.Length - 800) : t));
        });
        engine.Start();
        engine.BeginOutputReadLine();
        engine.BeginErrorReadLine();
    }

    // OBS and other recorders copy the window the old way, which only works without direct composition; and a covered window must keep drawing
    void StartView() {
        const string V = "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS";
        Environment.SetEnvironmentVariable(V, (Environment.GetEnvironmentVariable(V)
            + " --disable-direct-composition --disable-backgrounding-occluded-windows --disable-features=CalculateNativeWinOcclusion").Trim());
        var dll = Path.Combine(data, "WebView2Loader.dll");
        using (var r = Assembly.GetExecutingAssembly().GetManifestResourceStream("loader")) {
            var b = new byte[r.Length];
            int n = 0;
            while (n < b.Length) n += r.Read(b, n, b.Length - n);
            if (!File.Exists(dll) || new FileInfo(dll).Length != b.Length) File.WriteAllBytes(dll, b);
        }
        if (LoadLibrary(dll) == IntPtr.Zero) throw new Exception("Could not load " + dll);
        k1 = new EnvDone {
            f = (hr, env) => {
                if (hr < 0 || env == null) {
                    Ui(() => Fail(NoView(hr)));
                    return;
                }
                k2 = new ControllerDone { f = Ready };
                env.CreateController(Handle, k2);
            }
        };
        int h = CreateCoreWebView2EnvironmentWithOptions(null, Path.Combine(data, "view"), IntPtr.Zero, k1);
        if (h < 0) throw new Exception(NoView(h));
    }

    static string NoView(int hr) {
        return "The window could not be created (0x" + hr.ToString("x8")
            + ").\n\nIt needs Microsoft Edge WebView2 Runtime, which normally comes with Windows. Install it from Microsoft, or run \"SkinMakerEngine.exe gui\" to use your web browser instead.";
    }

    void Ready(int hr, IController c) {
        if (hr < 0 || c == null) {
            Ui(() => Fail(NoView(hr)));
            return;
        }
        try {
            ctl = c;
            c.getWebView(out web);
            ISettings s;
            web.getSettings(out s);
            s.putDialogs(0);
            s.putStatusBar(0);
            s.putDevTools(0);
            s.putMenus(0);
            var s3 = s as ISettings3;
            if (s3 != null) s3.putKeys(0);
            k3 = new DialogHandler { f = Dialog };
            long t;
            web.addDialog(k3, out t);
            Fit();
            Go();
        } catch (Exception x) { Ui(() => Fail(x.Message)); }
    }

    void Go() {
        if (web == null || url == null) return;
        web.Navigate(url);
        note.Visible = false;
        Safe(() => ctl.MoveFocus(0));
    }

    void Fit() {
        if (ctl == null) return;
        bool min = WindowState == FormWindowState.Minimized;
        ctl.putVisible(min ? 0 : 1);
        if (!min) ctl.putBounds(new RECT { l = 0, t = 0, r = ClientSize.Width, b = ClientSize.Height });
        if (small && !min) Focus_();
        small = min;
    }

    protected override void OnResize(EventArgs e) {
        base.OnResize(e);
        Safe(Fit);
    }

    protected override void OnMove(EventArgs e) {
        base.OnMove(e);
        Safe(() => ctl.ParentMoved());
    }

    // focus moves after the activation message is finished: WebView2 refuses calls made in the middle of it
    protected override void OnActivated(EventArgs e) {
        base.OnActivated(e);
        Focus_();
    }

    // size and focus calls are refused, with several kinds of error, while the page is hidden or blocked by a message box: that is harmless.
    // "Invalid state" means the browser part itself is gone.
    void Safe(Action a) {
        if (ctl == null) return;
        try { a(); }
        catch (Exception x) {
            if (Marshal.GetHRForException(x) == unchecked((int)0x8007139F)) Ui(() => Fail("The part of Skin Maker that shows the page stopped. Please open Skin Maker again.\n\nMods you saved are safe."));
        }
    }

    void Focus_() {
        Ui(() => {
            if (!asking && !closing && ActiveForm == this
                && WindowState != FormWindowState.Minimized) Safe(() => ctl.MoveFocus(0));
        });
    }

    string PickFolder(string title, string start) {
        var f = (IFileDialog)new FileOpenDialog();
        try {
            uint o;
            f.GetOptions(out o);
            f.SetOptions(o | 0x20 | 0x40); // folders only, and only real ones
            f.SetTitle(title);
            var id = typeof(IShellItem).GUID;
            IShellItem i;
            if (Directory.Exists(start) && SHCreateItemFromParsingName(start, IntPtr.Zero, ref id, out i) == 0) f.SetFolder(i);
            if (f.Show(Handle) != 0) return null;
            f.GetResult(out i);
            string p;
            i.GetDisplayName(0x80058000, out p);
            return p;
        } finally { Marshal.FinalReleaseComObject(f); }
    }

    // alert, confirm and "leave this page?" become normal Windows message boxes
    void Dialog(IDialogArgs a) {
        int kind;
        string m;
        IDeferral d;
        a.getKind(out kind);
        a.getMessage(out m);
        a.GetDeferral(out d);
        Ui(() => {
            asking = true;
            try {
                if (kind == 2) {
                    if (m.StartsWith("open:")) {
                        using (var f = new OpenFileDialog {
                            CheckFileExists = true,
                            Filter = "3D models (*.glb;*.gltf;*.obj)|*.glb;*.gltf;*.obj",
                            Title = "Import a model"
                        }) if (f.ShowDialog(this) == DialogResult.OK) {
                            a.putResult(f.FileName);
                            a.Accept();
                        }
                    } else if (m.StartsWith("folder:")) {
                        var w = m.Substring(7).Split('|');
                        var p = PickFolder(w[0], w.Length > 1 ? w[1] : "");
                        if (p != null) {
                            a.putResult(p);
                            a.Accept();
                        }
                    } else if (m.StartsWith("saveas:")) {
                        var n = Path.GetFileName(m.Substring(7));
                        var x = Path.GetExtension(n);
                        using (var f = new SaveFileDialog {
                            FileName = n,
                            DefaultExt = x.TrimStart('.'),
                            AddExtension = true,
                            Filter = (x == ".png" ? "PNG image" : x == ".glb" ? "glTF model" : "OBJ model")
                                + "|*" + x,
                            Title = "Export " + n
                        }) if (f.ShowDialog(this) == DialogResult.OK) {
                            a.putResult(f.FileName);
                            a.Accept();
                        }
                    }
                } else if (kind == 0) MessageBox.Show(this, m, Name_, MessageBoxButtons.OK,
                    MessageBoxIcon.Information);
                else if (MessageBox.Show(this, kind == 3
                    ? "Leave this page? Changes you have not saved will be lost." : m, Name_,
                    MessageBoxButtons.OKCancel, kind == 3 ? MessageBoxIcon.Warning
                    : MessageBoxIcon.Question) == DialogResult.OK) a.Accept();
            } finally {
                asking = false;
                d.Complete();
            }
        });
    }

    // ask the page whether closing would lose something
    protected override void OnFormClosing(FormClosingEventArgs e) {
        if (!closing && web != null && e.CloseReason != CloseReason.WindowsShutDown) {
            e.Cancel = true;
            if (asking || wait != null) return;
            wait = new System.Windows.Forms.Timer { Interval = 3000 };
            wait.Tick += (o, a) => Answer(null);
            wait.Start();
            k4 = new ScriptDone { f = (hr, j) => Ui(() => Answer(j)) };
            try { web.Execute("window.closeWarning?closeWarning():''", k4); }
            catch { Answer(null); }
            return;
        }
        closing = true;
        SavePlace();
        base.OnFormClosing(e);
    }

    void Answer(string json) {
        if (wait == null) return;
        wait.Stop();
        wait.Dispose();
        wait = null;
        var m = json != null && json.Length > 2 && json[0] == '"' ? json.Substring(1, json.Length - 2) : null;
        if (m != null) {
            asking = true;
            var r = MessageBox.Show(this, m, Name_, MessageBoxButtons.YesNo, MessageBoxIcon.Warning,
                MessageBoxDefaultButton.Button2);
            asking = false;
            if (r != DialogResult.Yes) return;
        }
        closing = true;
        Close();
    }

    protected override void OnFormClosed(FormClosedEventArgs e) {
        base.OnFormClosed(e);
        try { if (ctl != null) ctl.Close(); }
        catch { }
        try {
            if (engine != null && !engine.HasExited) {
                engine.StandardInput.Close();
                if (!engine.WaitForExit(2000)) engine.Kill();
            }
        } catch { }
    }

    [STAThread]
    static void Main() {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool first;
        var id = "PalworldSkinMaker-" + AppDomain.CurrentDomain.BaseDirectory.ToLowerInvariant().Replace('\\',
            '/');
        using (var mx = new Mutex(true, id, out first)) {
            if (!first) {
                var me = Process.GetCurrentProcess();
                foreach (var p in Process.GetProcessesByName(me.ProcessName)) if (p.Id != me.Id
                    && p.MainWindowHandle != IntPtr.Zero) {
                    if (IsIconic(p.MainWindowHandle)) ShowWindow(p.MainWindowHandle, 9);
                    SetForegroundWindow(p.MainWindowHandle);
                }
                return;
            }
            Application.Run(new MainForm());
        }
    }
}
