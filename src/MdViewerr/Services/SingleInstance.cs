using System.IO.Pipes;
using System.Security.Cryptography;
using System.Text;

namespace MdViewerr.Services;

/// <summary>
/// Task 73: one window per user (and data folder). A second launch — "Open with", a double-click, an agent running
/// <c>MdViewerr.exe plan.md</c> — hands its file to the running window over a named pipe and exits; the window opens it
/// as a tab and comes to the front. The pipe accepts the current user only (<see cref="PipeOptions.CurrentUserOnly"/>),
/// and the receiver opens the path exactly like a command-line file. Keyed on the data folder too, so a test instance
/// (its own MDV_DATA_DIR) never hands its files to the user's window. Pure System.* (the test project links it).
/// </summary>
public sealed class SingleInstance : IDisposable
{
	public const int MaxMessage = 32 * 1024;
	readonly Mutex _mutex;
	readonly CancellationTokenSource _stop = new();

	public string Name { get; }
	/// <summary>No other window of this user and data folder was running.</summary>
	public bool IsFirst { get; }

	public SingleInstance(string name)
	{
		Name = name;
		_mutex = new Mutex(true, @"Local\" + name, out var created);
		IsFirst = created;
	}

	/// <summary>The pipe / mutex name for a user and a data folder (hashed: no path or user name in the object name).</summary>
	public static string NameFor(string user, string dataDir) =>
		"MdViewerr-" + Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(user + "|" + Path.GetFullPath(dataDir).ToLowerInvariant())))[..20];

	/// <summary>Hand <paramref name="path"/> ("" = just come to the front) to the running window. False if nobody answered.</summary>
	public static bool Send(string name, string path, int timeoutMs = 1500)
	{
		try
		{
			using var pipe = new NamedPipeClientStream(".", name, PipeDirection.Out, PipeOptions.CurrentUserOnly);
			pipe.Connect(timeoutMs);
			var bytes = Encoding.UTF8.GetBytes(path.Replace("\r", "").Replace("\n", "") + "\n");
			if (bytes.Length > MaxMessage) return false;
			pipe.Write(bytes);
			pipe.Flush();
			return true;
		}
		catch (Exception e) when (e is TimeoutException or IOException or UnauthorizedAccessException) { return false; }
	}

	/// <summary>Serve second launches until disposed: each one's path (possibly "") goes to <paramref name="onPath"/>.</summary>
	public void Listen(Action<string> onPath) => _ = Task.Run(async () =>
	{
		while (!_stop.IsCancellationRequested)
		{
			try
			{
				await using var server = new NamedPipeServerStream(Name, PipeDirection.In, 1, PipeTransmissionMode.Byte,
					PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
				await server.WaitForConnectionAsync(_stop.Token);
				var buffer = new byte[MaxMessage];
				int read = 0, n;
				while (read < buffer.Length && (n = await server.ReadAsync(buffer.AsMemory(read), _stop.Token)) > 0) read += n;
				var text = Encoding.UTF8.GetString(buffer, 0, read);
				var line = text.Split('\n')[0].Trim();
				onPath(line);
			}
			catch (OperationCanceledException) { return; }
			catch (Exception e) when (e is IOException or UnauthorizedAccessException) { await Task.Delay(200); }
		}
	});

	public void Dispose()
	{
		_stop.Cancel();
		if (IsFirst) try { _mutex.ReleaseMutex(); } catch (ApplicationException) { /* another thread owns it */ }
		_mutex.Dispose();
	}
}
