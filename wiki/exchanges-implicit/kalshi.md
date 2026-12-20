Every endpoint in `kalshi`'s `api` definition is exposed as an **implicit method** — a thin, generated wrapper around the raw exchange endpoint. Use these for exchange-specific functionality the [CCXT API](/docs/exchanges/kalshi) does not cover.

These methods are available in every CCXT language — TypeScript, JavaScript, Python, PHP, C#, Go and Java. Call them by the camelCase name shown in the tables below (e.g. `publicGetMarkets`); Python and PHP use the snake_case form (`public_get_markets`), and Go uses the PascalCase form (`PublicGetMarkets`). Switch tabs for the call in each language:

<!-- tabs:start -->

#### **JavaScript**

```javascript
const kalshi = new ccxt.kalshi ();
const response = await kalshi.publicGetMarkets (params);
```

#### **TypeScript**

```typescript
import ccxt from 'ccxt';
const kalshi = new ccxt.kalshi ();
const response = await kalshi.publicGetMarkets (params);
```

#### **Python**

```python
import ccxt
kalshi = ccxt.kalshi()
response = kalshi.public_get_markets(params)
```

#### **PHP**

```php
$kalshi = new \ccxt\kalshi();
$response = $kalshi->public_get_markets($params);
```

#### **C#**

```csharp
using ccxt;
var kalshi = new Kalshi();
var response = await kalshi.publicGetMarkets(parameters);
```

#### **Go**

```go
kalshi := ccxt.NewKalshi(nil)
response := <-kalshi.PublicGetMarkets(params)
```

<!-- tabs:end -->

Path parameters wrapped in `{}` (e.g. `{pair}`) are substituted from `params`; everything else in `params` is sent as the query string or request body. **Cost** is the rate-limiter weight of each call.

📚 **Official kalshi API documentation:** [docs.kalshi.com](https://docs.kalshi.com/margin)

> 11 implicit endpoints across 2 access groups.

## public

| Method | HTTP | Endpoint | Cost |
| --- | --- | --- | --- |
| `publicGetMarkets` | GET | `markets` | 1 |
| `publicGetMarketsTicker` | GET | `markets/{ticker}` | 1 |
| `publicGetMarketsTickerOrderbook` | GET | `markets/{ticker}/orderbook` | 1 |
| `publicGetTrades` | GET | `trades` | 1 |
| `publicGetFundingRatesEstimate` | GET | `funding_rates/estimate` | 1 |
| `publicGetFundingRatesHistorical` | GET | `funding_rates/historical` | 1 |

## private

| Method | HTTP | Endpoint | Cost |
| --- | --- | --- | --- |
| `privateGetBalance` | GET | `balance` | 5 |
| `privateGetPositions` | GET | `positions` | 1 |
| `privateGetOrdersOrderId` | GET | `orders/{order_id}` | 1 |
| `privatePostOrders` | POST | `orders` | 1 |
| `privateDeleteOrdersOrderId` | DELETE | `orders/{order_id}` | 1 |

