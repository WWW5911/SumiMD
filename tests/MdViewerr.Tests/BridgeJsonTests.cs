using System.Text.Json;
using MdViewerr.Bridge;

namespace MdViewerr.Tests;

// Guards the C#↔JS contract. Property names here must match engine/src/bridge.ts.
public class BridgeJsonTests
{
	[Fact]
	public void Serialize_matches_engine_contract()
	{
		var json = BridgeJson.Serialize(new LoadDocument("a.md", "# hi"));

		using var doc = JsonDocument.Parse(json);
		var root = doc.RootElement;
		Assert.Equal("load", root.GetProperty("type").GetString());
		Assert.Equal("a.md", root.GetProperty("path").GetString());
		Assert.Equal("# hi", root.GetProperty("markdown").GetString());
	}

	[Theory]
	[InlineData("{\"kind\":\"ready\"}", "ready", null)]
	[InlineData("{\"kind\":\"link-clicked\",\"data\":\"https://x.test\"}", "link-clicked", "https://x.test")]
	public void ParseEvent_accepts_wellformed(string raw, string kind, string? data)
	{
		var e = BridgeJson.ParseEvent(raw);

		Assert.NotNull(e);
		Assert.Equal(kind, e.Kind);
		Assert.Equal(data, e.Data);
	}

	[Theory]
	[InlineData("{oops")]
	[InlineData("{}")]
	[InlineData("{\"kind\":\"\"}")]
	[InlineData("null")]
	[InlineData("[1,2]")]
	public void ParseEvent_rejects_malformed(string raw) => Assert.Null(BridgeJson.ParseEvent(raw));

	[Fact]
	public void Copy_request_matches_engine_contract() => // engine/src/bridge.ts parseHostMessage
		Assert.Equal("{\"format\":\"tex\",\"type\":\"copy\"}", BridgeJson.Serialize(new CopyRequest("tex")));
}
