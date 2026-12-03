using System.Text.Json;

namespace MdViewerr.Bridge;

// The only crossing between the C# shell and the web engine (spec: Boundaries).
// Mirrors engine/src/bridge.ts. Pure: no MAUI types, so tests can link this file directly.

/// <summary>C# → JS: {"type":"load","path":...,"markdown":...}</summary>
public sealed record LoadDocument(string Path, string Markdown)
{
	public string Type => "load";
}

/// <summary>JS → C#: {"kind":"ready"} | {"kind":"open-requested"} | {"kind":"link-clicked","data":url}</summary>
public sealed record WebEvent(string Kind, string? Data = null);

public static class BridgeJson
{
	static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);

	public static string Serialize(LoadDocument doc) => JsonSerializer.Serialize(doc, Options);

	/// <summary>Malformed or kind-less messages → null (the web view is a trust boundary).</summary>
	public static WebEvent? ParseEvent(string raw)
	{
		try
		{
			var e = JsonSerializer.Deserialize<WebEvent>(raw, Options);
			return string.IsNullOrEmpty(e?.Kind) ? null : e;
		}
		catch (JsonException)
		{
			return null;
		}
	}
}
