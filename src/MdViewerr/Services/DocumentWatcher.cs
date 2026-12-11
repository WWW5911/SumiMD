using MdViewerr.Bridge;

namespace MdViewerr.Services;

/// <summary>
/// Reloads a document when its file changes on disk. Pure System.IO (test-linked).
/// Handles the ways editors save: in-place write, temp-file + rename over the original
/// (atomic save), delete + recreate. A save fires several events, so they are debounced
/// into one reload; a file still locked mid-write is retried briefly; and a reload whose
/// text is unchanged (e.g. a "touch") is not reported.
/// </summary>
public sealed class DocumentWatcher : IDisposable
{
	readonly string _path;
	readonly Action<LoadDocument> _onChanged;
	readonly Func<int?>? _codePage; // the file's forced encoding (Task 50), read at each reload
	readonly int _debounceMs;
	readonly FileSystemWatcher _fsw;
	readonly Timer _debounce;
	readonly Lock _gate = new();
	string _lastText;
	bool _disposed;

	public DocumentWatcher(LoadDocument doc, Action<LoadDocument> onChanged, int debounceMs = 150, Func<int?>? codePage = null)
	{
		_path = Path.GetFullPath(doc.Path);
		_lastText = doc.Markdown;
		_onChanged = onChanged;
		_codePage = codePage;
		_debounceMs = debounceMs;
		_debounce = new Timer(_ => Reload());

		_fsw = new FileSystemWatcher(Path.GetDirectoryName(_path)!, Path.GetFileName(_path))
		{
			NotifyFilter = NotifyFilters.LastWrite | NotifyFilters.Size | NotifyFilters.FileName | NotifyFilters.CreationTime,
		};
		_fsw.Changed += (_, _) => Poke();
		_fsw.Created += (_, _) => Poke();
		_fsw.Renamed += (_, e) => { if (string.Equals(e.FullPath, _path, StringComparison.OrdinalIgnoreCase)) Poke(); };
		_fsw.EnableRaisingEvents = true;
	}

	void Poke() { _lastEvent = Environment.TickCount64; _debounce.Change(_debounceMs, Timeout.Infinite); } // restart the quiet period
	long _lastEvent;
	long _lastChange; // Task 97: the last event that changed the text (our own save and a touch don't count)

	/// <summary>Task 91: milliseconds since the file last changed on disk (long.MaxValue / 2 if never, while open).</summary>
	public long QuietMs => Volatile.Read(ref _lastEvent) is var t and > 0 ? Environment.TickCount64 - t : long.MaxValue / 2;

	/// <summary>
	/// Task 91: SuzuriMD's own save. Runs <paramref name="write"/> under the reload lock and, when it saved, takes
	/// <paramref name="text"/> as the known text, so the change events of our own write reload nothing.
	/// </summary>
	public SaveResult WriteThrough(string text, Func<SaveResult> write)
	{
		lock (_gate)
		{
			var r = write();
			if (r.Outcome == SaveOutcome.Saved) _lastText = text;
			return r;
		}
	}

	void Reload()
	{
		lock (_gate)
		{
			for (int attempt = 0; attempt < 5 && !_disposed; attempt++)
			{
				try
				{
					var doc = DocumentLoader.ReadAsync(_path, _codePage?.Invoke()).GetAwaiter().GetResult();
					// Touched, not changed — or our own save coming back: not "being written" (else undoing the undo right after an
					// undo would be refused as a burst).
					if (doc.Markdown == _lastText) { Volatile.Write(ref _lastEvent, _lastChange); return; }
					_lastChange = Volatile.Read(ref _lastEvent);
					_lastText = doc.Markdown;
					_onChanged(doc);
					return;
				}
				catch (FileNotFoundException)
				{
					return; // deleted (or mid delete-and-recreate): the Created event will poke again
				}
				catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
				{
					Thread.Sleep(100); // still locked by the writer: retry shortly
				}
			}
		}
	}

	public void Dispose()
	{
		lock (_gate) _disposed = true;
		_fsw.Dispose();
		_debounce.Dispose();
	}
}
