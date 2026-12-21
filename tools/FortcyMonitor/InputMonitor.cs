using System.Runtime.InteropServices;
using System.Text.Json;

internal static class InputMonitor
{
    private const uint WmInput = 0x00FF;
    private const uint RidevInputSink = 0x00000100;
    private static readonly WndProc WindowProcedureDelegate = DefWindowProc;
    private static readonly object Sync = new();
    private static double sampleTotal;
    private static long sampleCount;

    public static void Measure()
    {
        new Thread(Collect) { IsBackground = true, Name = "Fortcy Input Timing" }.Start();
        Thread.Sleep(TimeSpan.FromSeconds(10));
        lock (Sync)
        {
            Console.WriteLine(JsonSerializer.Serialize(new {
                averageLatencyMs = sampleCount > 0 ? Math.Round(sampleTotal / sampleCount, 2) : (double?)null,
                sampleCount, available = sampleCount > 0
            }));
        }
    }

    private static void Collect()
    {
        var module = GetModuleHandle(null);
        if (module == IntPtr.Zero) return;
        var windowClass = new WndClass {
            lpfnWndProc = Marshal.GetFunctionPointerForDelegate(WindowProcedureDelegate),
            hInstance = module, lpszClassName = "FortcyInputMonitorWindow"
        };
        if (RegisterClass(ref windowClass) == 0) return;
        var window = CreateWindowEx(0, windowClass.lpszClassName, "Fortcy Input Monitor",
            0, 0, 0, 0, 0, IntPtr.Zero, IntPtr.Zero, module, IntPtr.Zero);
        if (window == IntPtr.Zero) return;

        RawInputDevice[] devices = [
            new() { UsagePage = 1, Usage = 2, Flags = RidevInputSink, Target = window },
            new() { UsagePage = 1, Usage = 6, Flags = RidevInputSink, Target = window }
        ];
        if (!RegisterRawInputDevices(devices, (uint)devices.Length, (uint)Marshal.SizeOf<RawInputDevice>())) return;

        // Only message timestamps are sampled. No key values or mouse positions are read.
        while (GetMessage(out var message, IntPtr.Zero, 0, 0) > 0)
        {
            if (message.Message == WmInput)
            {
                var delay = unchecked((uint)GetTickCount64() - message.Time);
                if (delay <= 100)
                {
                    lock (Sync)
                    {
                        sampleTotal += delay;
                        sampleCount++;
                    }
                }
            }
            DispatchMessage(ref message);
        }
    }

    [UnmanagedFunctionPointer(CallingConvention.Winapi)]
    private delegate IntPtr WndProc(IntPtr windowHandle, uint message, IntPtr wParam, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct WndClass
    {
        public uint style;
        public IntPtr lpfnWndProc;
        public int cbClsExtra;
        public int cbWndExtra;
        public IntPtr hInstance;
        public IntPtr hIcon;
        public IntPtr hCursor;
        public IntPtr hbrBackground;
        public string? lpszMenuName;
        public string lpszClassName;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct RawInputDevice
    {
        public ushort UsagePage;
        public ushort Usage;
        public uint Flags;
        public IntPtr Target;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct NativeMessage
    {
        public IntPtr HWnd;
        public uint Message;
        public UIntPtr WParam;
        public IntPtr LParam;
        public uint Time;
        public Point Point;
        public uint Private;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Point
    {
        public int X;
        public int Y;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr GetModuleHandle(string? moduleName);

    [DllImport("kernel32.dll")]
    private static extern ulong GetTickCount64();

    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern ushort RegisterClass(ref WndClass windowClass);

    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr CreateWindowEx(uint extendedStyle, string className, string windowName, uint style, int x, int y, int width, int height, IntPtr parent, IntPtr menu, IntPtr instance, IntPtr parameter);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool RegisterRawInputDevices(RawInputDevice[] devices, uint deviceCount, uint deviceSize);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetMessage(out NativeMessage message, IntPtr windowHandle, uint messageFilterMin, uint messageFilterMax);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr DispatchMessage(ref NativeMessage message);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr DefWindowProc(IntPtr windowHandle, uint message, IntPtr wParam, IntPtr lParam);
}
