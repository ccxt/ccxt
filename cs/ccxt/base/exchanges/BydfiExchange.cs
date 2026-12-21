namespace ccxt;

public class BydfiExchange : Exchange
{
    public BydfiExchange(object args = null) : base(args) {}

    public object decodeBydfiSpot(object data) => BydfiProto.DecodeSpot((byte[])data);

    public object decodeBydfiContract(object data) => BydfiProto.DecodeContract((byte[])data);
}
