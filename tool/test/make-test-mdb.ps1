# Makes a small Access file with a database password, the way a Busy file has one. Run with 32-bit PowerShell.
param([string]$File, [string]$Password)
if (Test-Path $File) { Remove-Item $File }
$cs = "Provider=Microsoft.Jet.OLEDB.4.0;Data Source=$File;Jet OLEDB:Database Password=$Password"
$cat = New-Object -ComObject ADOX.Catalog; $cat.Create($cs) | Out-Null
$c = $cat.ActiveConnection
$c.Execute("CREATE TABLE T (Code LONG PRIMARY KEY, Name TEXT(60), Amt DOUBLE, [On] YESNO, D DATETIME, N TEXT(10))") | Out-Null
$c.Execute("INSERT INTO T (Code, Name, Amt, [On], D) VALUES (1, 'one', 10.5, True, #2026-10-18#)") | Out-Null
$c.Execute("INSERT INTO T (Code, Name, Amt, [On], D) VALUES (2, 'two', 20, False, #2026-10-19#)") | Out-Null
$c.Close()
