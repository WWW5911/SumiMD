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

	void Poke() => _debounce.Change(_debounceMs, Timeout.Infinite); // restart the quiet period

	void Reload()
	{
		lock (_gate)
		{
			for (int attempt = 0; attempt < 5 && !_disposed; attempt++)
			{
				try
				{
					var doc = DocumentLoader.ReadAsync(_path, _codePage?.Invoke()).GetAwaiter().GetResult();
					if (doc.Markdown == _lastText) return; // touched, not changed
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
