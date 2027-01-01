// pack.exe <empty installer> <program folder> <result>
// Result: installer, packed pieces, list of files and pieces, footer. The installer reads itself from the end.
using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;

static class Packer
{
    const int Piece = 24 << 20;
    static int Main(string[] a)
    {
        string root = Path.GetFullPath(a[1]).TrimEnd('\\');
        string[] files = Directory.GetFiles(root, "*", SearchOption.AllDirectories);
        Array.Sort(files, StringComparer.OrdinalIgnoreCase);
        var list = new StringBuilder();
        var pieces = new List<byte[]>();
        byte[] now = new byte[Piece];
        int at = 0;
        foreach (string f in files)
        {
            using (var s = File.OpenRead(f))
            {
                list.Append("F\t").Append(s.Length).Append('\t').Append(f.Substring(root.Length + 1)).Append('\n');
                int n;
                while ((n = s.Read(now, at, Piece - at)) > 0 || s.Position < s.Length)
                {
                    at += n;
                    if (at == Piece) { pieces.Add(now); now = new byte[Piece]; at = 0; }
                }
            }
        }
        Array.Resize(ref now, at);
        if (at > 0) pieces.Add(now);
        var packed = new byte[pieces.Count][];
        Parallel.For(0, pieces.Count, new ParallelOptions { MaxDegreeOfParallelism = 4 }, i => { packed[i] = Lzms.Pack(pieces[i], pieces[i].Length); });
        using (var o = File.Create(a[2]))
        {
            byte[] stub = File.ReadAllBytes(a[0]);
            o.Write(stub, 0, stub.Length);
            for (int i = 0; i < packed.Length; i++)
            {
                string sum;
                using (var h = SHA256.Create()) sum = Convert.ToBase64String(h.ComputeHash(pieces[i]));
                list.Append("P\t").Append(packed[i].Length).Append('\t').Append(pieces[i].Length).Append('\t').Append(sum).Append('\n');
                o.Write(packed[i], 0, packed[i].Length);
            }
            byte[] text = Encoding.UTF8.GetBytes(list.ToString());
            long where = o.Position;
            o.Write(text, 0, text.Length);
            var w = new BinaryWriter(o);
            w.Write((long)stub.Length); w.Write(where); w.Write((long)text.Length); w.Write(Encoding.ASCII.GetBytes("MANPUSET"));
            w.Flush();
            Console.WriteLine("файлов " + files.Length + ", кусков " + pieces.Count + ", итог " + (o.Length >> 20) + " МБ");
        }
        return 0;
    }
}
