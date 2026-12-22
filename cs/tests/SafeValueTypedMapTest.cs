using System;
using System.Collections.Generic;

namespace Tests;

using ccxt;

public partial class BaseTest
{
    // markets_by_id is IDictionary<string, List<object>>: a lookup must read it in place, not copy the map
    public void testSafeValueTypedMap()
    {
        var exchange = new ccxt.Exchange();
        var byId = new Dictionary<string, List<object>>();
        for (var i = 0; i < 5000; i++)
        {
            byId["M" + i + "USDT"] = new List<object>() { new Dictionary<string, object>() { { "id", "M" + i + "USDT" } } };
        }
        byId["NULLED"] = null;
        exchange.markets_by_id = byId;
        Assert(ReferenceEquals(exchange.safeList(exchange.markets_by_id, "M7USDT"), byId["M7USDT"]), "safeList must return the stored list");
        Assert(exchange.safeList(exchange.markets_by_id, "MISSING") == null, "a missing id must return null");
        Assert(exchange.safeList(exchange.markets_by_id, "NULLED") == null, "a null entry must return null");
        var fallback = new List<object>();
        Assert(ReferenceEquals(exchange.safeList(exchange.markets_by_id, "MISSING", fallback), fallback), "a missing id must return the default");
        var before = GC.GetAllocatedBytesForCurrentThread();
        for (var i = 0; i < 100; i++)
        {
            exchange.safeList(exchange.markets_by_id, "M7USDT");
        }
        var perCall = (GC.GetAllocatedBytesForCurrentThread() - before) / 100;
        Assert(perCall < 1024, "safeList on markets_by_id allocated " + perCall + " bytes per call (the map was copied)");
    }
}
