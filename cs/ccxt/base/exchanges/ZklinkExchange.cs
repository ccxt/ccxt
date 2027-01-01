namespace ccxt;

public partial class ZklinkExchange : Exchange
{
    public ZklinkExchange(object args = null) : base(args) {}

    public async Task<object> getZKContractSignatureObj(object seed, object parameters)
    {
        throw new Exception("Apex currently does not support create order in C# language");
    }

    public async Task<object> getZKTransferSignatureObj(object seed, object parameters)
    {
        throw new Exception("Apex currently does not support create order in C# language");
    }
}
