Option Explicit
Dim sw, fso, list, line, fields, source, destination, kind, doc, errors, warnings
Dim title, ok, exportData, viewIds, viewNames, i, output, existing, parent, log
Set fso = CreateObject("Scripting.FileSystemObject")
If WScript.Arguments.Count <> 2 Then
  WScript.Echo "Usage: cscript export-solidworks.vbs manifest.txt log.txt"
  WScript.Quit 1
End If
Set list = fso.OpenTextFile(WScript.Arguments(0), 1, False, -1)
Set log = fso.CreateTextFile(WScript.Arguments(1), True, True)
On Error Resume Next
Set sw = CreateObject("SldWorks.Application")
If Err.Number <> 0 Then
  log.WriteLine "ERROR" & vbTab & Err.Description
  WScript.Quit 2
End If
Err.Clear
sw.Visible = True
Set exportData = Nothing
viewIds = Array(7, 1, 5)
viewNames = Array("iso", "front", "top")
Do Until list.AtEndOfStream
  line = list.ReadLine
  fields = Split(line, vbTab)
  If UBound(fields) = 2 Then
    source = fields(0)
    destination = fields(1)
    kind = CLng(fields(2))
    Set existing = Nothing
    Err.Clear
    Set existing = sw.GetOpenDocumentByName(source)
    If Not existing Is Nothing Then
      log.WriteLine "SKIP" & vbTab & source & vbTab & "Already open"
    Else
      parent = fso.GetParentFolderName(source)
      sw.SetCurrentWorkingDirectory parent
      errors = CLng(0)
      warnings = CLng(0)
      Set doc = Nothing
      Err.Clear
      Set doc = sw.OpenDoc(source, kind)
      If doc Is Nothing Then
        log.WriteLine "ERROR" & vbTab & source & vbTab & "Open: " & errors & " " & Err.Description
      Else
        title = doc.GetTitle
        doc.ClearSelection2 True
        If kind = 2 Then
          For i = 0 To 2
            doc.ShowNamedView2 "", viewIds(i)
            doc.ViewZoomtofit2
            output = destination & "\" & viewNames(i) & ".png"
            errors = CLng(0)
            warnings = CLng(0)
            Err.Clear
            ok = doc.SaveAs3(output, 0, 1)
            If fso.FileExists(output) Then
              log.WriteLine "OK" & vbTab & source & vbTab & output
            Else
              log.WriteLine "ERROR" & vbTab & source & vbTab & "PNG: " & errors & " " & Err.Description
            End If
          Next
        Else
          output = destination & "\model.stl"
          errors = CLng(0)
          warnings = CLng(0)
          Err.Clear
          ok = doc.SaveAs3(output, 0, 1)
          If fso.FileExists(output) Then
            log.WriteLine "OK" & vbTab & source & vbTab & output
          Else
            log.WriteLine "ERROR" & vbTab & source & vbTab & "STL: " & errors & " " & Err.Description
          End If
        End If
        sw.CloseDoc title
      End If
    End If
  End If
  WScript.Sleep 100
Loop
list.Close
log.Close
sw.ExitApp
