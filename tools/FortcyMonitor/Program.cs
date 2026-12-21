using System.Text.Json;
using LibreHardwareMonitor.Hardware;
using LibreHardwareMonitor.PawnIo;

// Independent sampling intervals, one bundled runtime.
switch (args)
{
    case ["input"]:
        InputMonitor.Measure();
        break;
    case ["temperatures"]:
        ReadTemperatures();
        break;
    default:
        Console.Error.WriteLine("Expected input or temperatures.");
        return 1;
}
return 0;

static void ReadTemperatures()
{
    var computer = new Computer { IsCpuEnabled = true, IsGpuEnabled = true };
    computer.Open();
    try
    {
        var cpu = ReadFirst(computer.Hardware.Where(h => h.HardwareType == HardwareType.Cpu),
            ["CPU Package", "Tctl/Tdie", "Core Average", "Core Max", "CPU Die", "CCD Average"]);
        var gpus = computer.Hardware.Where(h => h.HardwareType is
            HardwareType.GpuNvidia or HardwareType.GpuAmd or HardwareType.GpuIntel);
        var gpu = ReadFirst(gpus.OrderBy(h => h.HardwareType == HardwareType.GpuIntel),
            ["GPU Core", "GPU Temperature", "GPU Package"]);

        Console.WriteLine(JsonSerializer.Serialize(new {
            cpuTemperatureC = cpu, gpuTemperatureC = gpu,
            cpuAvailable = cpu.HasValue, gpuAvailable = gpu.HasValue,
            cpuSource = cpu.HasValue ? "LibreHardwareMonitor" : "Unavailable",
            gpuSource = gpu.HasValue ? "LibreHardwareMonitor" : "Unavailable",
            pawnIoInstalled = PawnIo.IsInstalled, pawnIoVersion = PawnIo.Version?.ToString()
        }));
    }
    finally
    {
        computer.Close();
    }
}

static float? ReadFirst(IEnumerable<IHardware> devices, string[] preferred)
{
    foreach (var device in devices)
    {
        foreach (var part in device.SubHardware.Prepend(device))
        {
            part.Update();
            var temperatures = part.Sensors.Where(s => s.SensorType == SensorType.Temperature
                && s.Value is float value && float.IsFinite(value)).ToArray();
            foreach (var name in preferred)
            {
                var sensor = temperatures.FirstOrDefault(s => s.Name.Equals(name, StringComparison.OrdinalIgnoreCase));
                if (sensor?.Value is float reading) return reading;
            }
            if (temperatures.FirstOrDefault()?.Value is float fallback) return fallback;
        }
    }
    return null;
}
