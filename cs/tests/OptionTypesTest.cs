using ccxt;

namespace Tests;

public partial class BaseTest
{
    public void testOptionTypes()
    {
        var exchange = new Exchange(Dict("id", "sampleexchange", "options", Dict("fetchX", Dict(
            "wrongBool", "yes", "wrongString", 5, "wrongInteger", "5", "fractionInteger", 1.5, "integralDouble", 2.0))));
        foreach (var (call, msg) in new (Action, string)[]
        {
            (() => exchange.handleOptionBoolAndParams(Dict(), "fetchX", "wrongBool", false), "fetchX() option wrongBool must be a boolean"),
            (() => exchange.handleOptionStringAndParams(Dict(), "fetchX", "wrongString", "x"), "fetchX() option wrongString must be a string"),
            (() => exchange.handleOptionIntegerAndParams(Dict(), "fetchX", "wrongInteger", 1), "fetchX() option wrongInteger must be an integer"),
            (() => exchange.handleOptionIntegerAndParams(Dict(), "fetchX", "fractionInteger", 1), "fetchX() option fractionInteger must be an integer"),
            (() => exchange.handleMarginModeAndParams("fetchX", Dict("marginMode", false)), "fetchX() option marginMode must be a string"),
        })
            assertOptionThrows(call, msg);
        Assert(Equals(exchange.handleOptionIntegerAndParams(Dict(), "fetchX", "integralDouble", 1).Item1, (Int64)2), "an integral double option reads as Int64");
    }

    static void assertOptionThrows(Action call, string message)
    {
        try { call(); }
        catch (BadRequest e) { Assert(e.Message.Contains(message), "unexpected BadRequest message for: " + message); return; }
        Assert(false, "expected a BadRequest: " + message);
    }
}
