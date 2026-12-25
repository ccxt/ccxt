using Newtonsoft.Json.Linq;

namespace Tests;

public partial class BaseTest
{
    public void testBydfiProto()
    {
        var exchange = new ccxt.BydfiExchange(new Dictionary<string, object> { ["id"] = "sampleexchange" });
        // Explicit zero, int64 precision, and replacement of an earlier oneof body.
        var spot = exchange.decodeBydfiSpot(Convert.FromHexString("2800308180808080808010ea1200f21200"));
        Assert(JToken.DeepEquals(JToken.FromObject(spot), JObject.Parse(
            @"{""createTime"":""0"",""sendTime"":""9007199254740993"",""publicIncreaseDepths"":{}}")), "BYDFi spot wrapper");

        foreach (var (wire, expected) in new[] {
            ("fa7d120a070a033130301809188180808080808010",
                @"{""depthInfo"":{""asks"":[{""price"":""100"",""count"":9}],""version"":""9007199254740993""}}"),
            ("a27d0cc00202d20203010002d00205",
                @"{""contract"":{""riskLimitType"":""BY_VALUE"",""maxNumOrders"":[1,0,2,5]}}"),
            ("927d080a060a0161120162", @"{""commonConfig"":{""config"":{""a"":""b""}}}")
        })
        {
            var result = exchange.decodeBydfiContract(Convert.FromHexString(wire));
            Assert(JToken.DeepEquals(JToken.FromObject(result), JObject.Parse(expected)), "BYDFi contract " + wire);
        }

        foreach (string wire in new[] { "00", "80", "fa7d020a01" })
        {
            try
            {
                exchange.decodeBydfiContract(Convert.FromHexString(wire));
            }
            catch (FormatException) { continue; }
            throw new Exception("BYDFi accepted malformed input " + wire);
        }
    }
}
