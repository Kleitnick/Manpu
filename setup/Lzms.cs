// Windows has a strong compressor of its own, so the installer needs no extra libraries.
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;

static class Lzms
{
    const uint Algorithm = 5;
    [DllImport("cabinet.dll", SetLastError = true)] static extern bool CreateCompressor(uint algorithm, IntPtr allocation, out IntPtr handle);
    [DllImport("cabinet.dll", SetLastError = true)] static extern bool SetCompressorInformation(IntPtr handle, int kind, ref uint value, IntPtr size);
    [DllImport("cabinet.dll", SetLastError = true)] static extern bool Compress(IntPtr handle, byte[] data, IntPtr size, byte[] result, IntPtr room, out IntPtr used);
    [DllImport("cabinet.dll", SetLastError = true)] static extern bool CloseCompressor(IntPtr handle);
    [DllImport("cabinet.dll", SetLastError = true)] static extern bool CreateDecompressor(uint algorithm, IntPtr allocation, out IntPtr handle);
    [DllImport("cabinet.dll", SetLastError = true)] static extern bool Decompress(IntPtr handle, byte[] data, IntPtr size, byte[] result, IntPtr room, out IntPtr used);
    [DllImport("cabinet.dll", SetLastError = true)] static extern bool CloseDecompressor(IntPtr handle);

    public static byte[] Pack(byte[] data, int length)
    {
        IntPtr h, used;
        if (!CreateCompressor(Algorithm, IntPtr.Zero, out h)) throw new Win32Exception();
        try
        {
            uint block = (uint)Math.Max(1 << 20, length);
            if (!SetCompressorInformation(h, 1, ref block, (IntPtr)4)) throw new Win32Exception();
            byte[] room = new byte[length + (length >> 3) + 65536];
            if (!Compress(h, data, (IntPtr)length, room, (IntPtr)room.Length, out used)) throw new Win32Exception();
            Array.Resize(ref room, (int)used);
            return room;
        }
        finally { CloseCompressor(h); }
    }
    public static byte[] Open(byte[] data, int length)
    {
        IntPtr h, used;
        if (!CreateDecompressor(Algorithm, IntPtr.Zero, out h)) throw new Win32Exception();
        try
        {
            byte[] result = new byte[length];
            if (!Decompress(h, data, (IntPtr)data.Length, result, (IntPtr)length, out used) || (int)used != length) throw new Win32Exception();
            return result;
        }
        finally { CloseDecompressor(h); }
    }
}
