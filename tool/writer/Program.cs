// busy-write.exe — talks to one Busy MS Access year file. One JSON request per line on stdin, one JSON answer per line on stdout.
//   {"cmd":"open","file":"…\\db12026.bds","password":"…"}
//   {"cmd":"rows","table":"Master1","where":{"Code":1283}}            where value may be a list (= any of)
//   {"cmd":"max","table":"Tran1","col":"VchCode","where":{}}
//   {"cmd":"last","table":"Tran1","where":{"VchType":9},"order":"VchCode"}
//   {"cmd":"apply","guards":[{"table":"Tran1","col":"VchCode","expect":5222}],"ins":[["Tran1",{…}]],"upd":[["Folio1",{key},{set}]]}
// apply = ONE transaction: every guard must hold, every update must touch exactly one row, or nothing at all is written.
// It refuses to write unless the file BUSY-LINK-TEST-COPY.txt sits beside the Busy file (test copies only, for now).
using System;
using System.Collections;
using System.Collections.Generic;
using System.Data;
using System.Data.OleDb;
using System.Globalization;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

static class Program
{
    static OleDbConnection con; static string file;
    static readonly Dictionary<string, Dictionary<string, KeyValuePair<Type, int>>> schema = new Dictionary<string, Dictionary<string, KeyValuePair<Type, int>>>(StringComparer.OrdinalIgnoreCase);
    static readonly CultureInfo inv = CultureInfo.InvariantCulture;

    static int Main()
    {
        var utf8 = new UTF8Encoding(false);
        var input = new StreamReader(Console.OpenStandardInput(), utf8);
        var output = new StreamWriter(Console.OpenStandardOutput(), utf8) { AutoFlush = true };
        var js = new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 64 };
        string line;
        while ((line = input.ReadLine()) != null)
        {
            if (line.Trim().Length == 0) continue;
            string answer;
            try { answer = "{\"ok\":true,\"data\":" + Run(js.Deserialize<Dictionary<string, object>>(line)) + "}"; }
            catch (Exception e) { answer = "{\"ok\":false,\"error\":" + Str(e.Message) + "}"; }
            output.WriteLine(answer);
        }
        if (con != null) con.Dispose();
        return 0;
    }

    static string S(Dictionary<string, object> q, string k) { object v; return q.TryGetValue(k, out v) && v != null ? Convert.ToString(v, inv) : ""; }
    static Dictionary<string, object> D(object o) { return o as Dictionary<string, object> ?? new Dictionary<string, object>(); }
    static string Name(string n) { if (!Regex.IsMatch(n ?? "", "^[A-Za-z0-9_]{1,64}$")) throw new Exception("Bad name: " + n); return "[" + n + "]"; }

    static string Run(Dictionary<string, object> q)
    {
        var cmd = S(q, "cmd");
        if (cmd == "open")
        {
            if (con != null) { con.Dispose(); con = null; schema.Clear(); }
            file = S(q, "file"); if (!File.Exists(file)) throw new Exception("Busy file not found: " + file);
            var b = new OleDbConnectionStringBuilder { Provider = "Microsoft.Jet.OLEDB.4.0", DataSource = file };
            b["Jet OLEDB:Database Password"] = S(q, "password"); b["Mode"] = "Share Deny None";
            con = new OleDbConnection(b.ConnectionString); con.Open();
            return "{\"testCopy\":" + (TestCopy() ? "true" : "false") + "}";
        }
        if (con == null) throw new Exception("Not open.");
        if (cmd == "rows") { var c = con.CreateCommand(); c.CommandText = "SELECT * FROM " + Name(S(q, "table")) + Where(c, S(q, "table"), D(q.ContainsKey("where") ? q["where"] : null)); return Rows(c); }
        if (cmd == "last") { var c = con.CreateCommand(); c.CommandText = "SELECT TOP 1 * FROM " + Name(S(q, "table")) + Where(c, S(q, "table"), D(q.ContainsKey("where") ? q["where"] : null)) + " ORDER BY " + Name(S(q, "order")) + " DESC"; return Rows(c); }
        if (cmd == "max") { var c = con.CreateCommand(); c.CommandText = "SELECT MAX(" + Name(S(q, "col")) + ") FROM " + Name(S(q, "table")) + Where(c, S(q, "table"), D(q.ContainsKey("where") ? q["where"] : null)); return Val(c.ExecuteScalar()); }
        if (cmd == "apply") return Apply(q);
        throw new Exception("Unknown command: " + cmd);
    }

    static bool TestCopy() { return File.Exists(Path.Combine(Path.GetDirectoryName(file) ?? "", "BUSY-LINK-TEST-COPY.txt")); }

    static Dictionary<string, KeyValuePair<Type, int>> Cols(string table, OleDbTransaction tx = null)
    {
        Dictionary<string, KeyValuePair<Type, int>> m;
        if (schema.TryGetValue(table, out m)) return m;
        m = new Dictionary<string, KeyValuePair<Type, int>>(StringComparer.OrdinalIgnoreCase);
        using (var c = con.CreateCommand())
        {
            c.Transaction = tx; c.CommandText = "SELECT * FROM " + Name(table) + " WHERE 1=0";
            using (var r = c.ExecuteReader(CommandBehavior.SchemaOnly))
                foreach (DataRow row in r.GetSchemaTable().Rows) m[(string)row["ColumnName"]] = new KeyValuePair<Type, int>((Type)row["DataType"], (int)row["ProviderType"]);
        }
        schema[table] = m; return m;
    }

    static OleDbParameter Param(string table, string col, object v, OleDbTransaction tx = null)
    {
        KeyValuePair<Type, int> t;
        if (!Cols(table, tx).TryGetValue(col, out t)) throw new Exception(table + " has no column " + col);
        var p = new OleDbParameter { OleDbType = (OleDbType)t.Value, IsNullable = true };
        if (v == null) { p.Value = DBNull.Value; return p; }
        if (t.Key == typeof(DateTime))
        {
            var s = Convert.ToString(v, inv); if (s.Length < 19) throw new Exception(table + "." + col + ": not a date: " + s);
            p.OleDbType = OleDbType.Date; p.Value = DateTime.ParseExact(s.Substring(0, 19), "yyyy-MM-dd'T'HH:mm:ss", inv);   // the clock time as written, no time-zone shifting
        }
        else if (t.Key == typeof(bool)) p.Value = Convert.ToBoolean(v, inv);
        else if (t.Key == typeof(string)) p.Value = Convert.ToString(v, inv);
        else if (t.Key == typeof(byte[])) throw new Exception(table + "." + col + ": binary columns are not written");
        else p.Value = Convert.ChangeType(v, t.Key, inv);
        return p;
    }

    static string Where(OleDbCommand c, string table, Dictionary<string, object> w, OleDbTransaction tx = null)
    {
        var parts = new List<string>();
        foreach (var kv in w)
        {
            var list = kv.Value as ArrayList; if (list == null && kv.Value is object[]) list = new ArrayList((object[])kv.Value);
            if (list != null)
            {
                if (list.Count == 0) { parts.Add("1=0"); continue; }
                var marks = new List<string>(); foreach (var v in list) { marks.Add("?"); c.Parameters.Add(Param(table, kv.Key, v, tx)); }
                parts.Add(Name(kv.Key) + " IN (" + string.Join(",", marks) + ")");
            }
            else if (kv.Value == null) parts.Add(Name(kv.Key) + " IS NULL");
            else { parts.Add(Name(kv.Key) + " = ?"); c.Parameters.Add(Param(table, kv.Key, kv.Value, tx)); }
        }
        return parts.Count == 0 ? "" : " WHERE " + string.Join(" AND ", parts);
    }

    static string Apply(Dictionary<string, object> q)
    {
        if (!TestCopy()) throw new Exception("Writing is switched off for this Busy company (it is not marked as a test copy).");
        int ins = 0, upd = 0;
        using (var tx = con.BeginTransaction(IsolationLevel.ReadCommitted))
        {
            try
            {
                foreach (var g0 in (q.ContainsKey("guards") ? q["guards"] as ArrayList : null) ?? new ArrayList())
                {
                    var g = D(g0); var table = S(g, "table");
                    using (var c = con.CreateCommand())
                    {
                        c.Transaction = tx; c.CommandText = "SELECT MAX(" + Name(S(g, "col")) + ") FROM " + Name(table) + Where(c, table, D(g.ContainsKey("where") ? g["where"] : null), tx);
                        var got = c.ExecuteScalar(); var have = got == null || got is DBNull ? 0.0 : Convert.ToDouble(got, inv);
                        if (Math.Abs(have - Convert.ToDouble(g["expect"], inv)) > 0.00001) throw new Exception("Busy changed while the voucher was being worked out (" + table + "." + S(g, "col") + "). Nothing was written; it will be tried again.");
                    }
                }
                foreach (var u0 in (q.ContainsKey("upd") ? q["upd"] as ArrayList : null) ?? new ArrayList())
                {
                    var u = u0 as ArrayList; var table = Convert.ToString(u[0], inv); var key = D(u[1]); var set = D(u[2]);
                    if (key.Count == 0 || set.Count == 0) throw new Exception("An update without a key.");
                    using (var c = con.CreateCommand())
                    {
                        c.Transaction = tx; var sets = new List<string>();
                        foreach (var kv in set) { sets.Add(Name(kv.Key) + " = ?"); c.Parameters.Add(Param(table, kv.Key, kv.Value, tx)); }
                        c.CommandText = "UPDATE " + Name(table) + " SET " + string.Join(", ", sets) + Where(c, table, key, tx);
                        var n = c.ExecuteNonQuery(); if (n != 1) throw new Exception(table + ": an update touched " + n + " rows instead of 1.");
                        upd++;
                    }
                }
                foreach (var i0 in (q.ContainsKey("ins") ? q["ins"] as ArrayList : null) ?? new ArrayList())
                {
                    var i = i0 as ArrayList; var table = Convert.ToString(i[0], inv); var row = D(i[1]);
                    using (var c = con.CreateCommand())
                    {
                        c.Transaction = tx; var names = new List<string>(); var marks = new List<string>();
                        foreach (var kv in row) { names.Add(Name(kv.Key)); marks.Add("?"); c.Parameters.Add(Param(table, kv.Key, kv.Value, tx)); }
                        c.CommandText = "INSERT INTO " + Name(table) + " (" + string.Join(", ", names) + ") VALUES (" + string.Join(", ", marks) + ")";
                        if (c.ExecuteNonQuery() != 1) throw new Exception(table + ": a row was not added.");
                        ins++;
                    }
                }
                tx.Commit();
            }
            catch { try { tx.Rollback(); } catch { } throw; }
        }
        return "{\"inserted\":" + ins + ",\"updated\":" + upd + "}";
    }

    // ---- answers as JSON, shaped like Busy Link's own reader gives them (dates as 2026-10-18T00:00:00.000Z) ----
    static string Rows(OleDbCommand c)
    {
        var sb = new StringBuilder("[");
        using (c) using (var r = c.ExecuteReader())
        {
            bool first = true;
            while (r.Read())
            {
                if (!first) sb.Append(','); first = false; sb.Append('{');
                for (int i = 0; i < r.FieldCount; i++) { if (i > 0) sb.Append(','); sb.Append(Str(r.GetName(i))).Append(':').Append(Val(r.GetValue(i))); }
                sb.Append('}');
            }
        }
        return sb.Append(']').ToString();
    }

    static string Val(object v)
    {
        if (v == null || v is DBNull) return "null";
        if (v is bool) return (bool)v ? "true" : "false";
        if (v is DateTime) return "\"" + ((DateTime)v).ToString("yyyy-MM-dd'T'HH:mm:ss", inv) + ".000Z\"";
        if (v is string) return Str((string)v);
        if (v is byte[]) return "null";
        if (v is float) return ((double)(float)v).ToString("R", inv);
        if (v is double) { var d = (double)v; return double.IsNaN(d) || double.IsInfinity(d) ? "null" : d.ToString("R", inv); }
        if (v is decimal) return ((decimal)v).ToString(inv);
        if (v is Guid) return Str(v.ToString());
        return Convert.ToString(v, inv);
    }

    static string Str(string s)
    {
        var sb = new StringBuilder("\"");
        foreach (var ch in s ?? "")
        {
            if (ch == '"') sb.Append("\\\""); else if (ch == '\\') sb.Append("\\\\"); else if (ch == '\n') sb.Append("\\n"); else if (ch == '\r') sb.Append("\\r"); else if (ch == '\t') sb.Append("\\t");
            else if (ch < 32 || ch == '\u2028' || ch == '\u2029') sb.Append("\\u").Append(((int)ch).ToString("x4")); else sb.Append(ch);
        }
        return sb.Append('"').ToString();
    }
}
