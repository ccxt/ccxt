namespace ccxt;

public partial class DydxExchange : Exchange
{
    public DydxExchange(object args = null) : base(args) {}

    public async Task<object> loadDydxProtos()
    {
        throw new Exception("Dydx currently does not support create order / transfer asset in C# language");
    }

    public Int64 toDydxLong(object numStr)
    {
        throw new Exception("Dydx currently does not support create order / transfer asset in C# language");
    }

    // The body is a single throw (no return path), so the declared type is free; the
    // Dictionary spelling is what lets dydx#retrieveCredentials's `credentials` local join
    // its safeDict initializer (IDictionary) with this write.
    public Dictionary<string, object> retrieveDydxCredentials(object entropy)
    {
        throw new Exception("Dydx currently does not support create order / transfer asset in C# language");
    }

    public object encodeDydxTxForSimulation(
        object message,
        object memo,
        object sequence,
        object publicKey)
    {
        throw new Exception("Dydx currently does not support create order / transfer asset in C# language");
    }

    public object encodeDydxTxForSigning(
        object message,
        object memo,
        object chainId,
        object account,
        object authenticators,
        object fee)
    {
        throw new Exception("Dydx currently does not support create order / transfer asset in C# language");
    }

    public object encodeDydxTxRaw(object signDoc, object signature)
    {
        throw new Exception("Dydx currently does not support create order / transfer asset in C# language");
    }
}
