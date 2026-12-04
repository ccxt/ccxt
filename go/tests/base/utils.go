package base

import (
	"encoding/json"
	"fmt"
	"io/ioutil"
	"log"
	"os"
	"reflect"
	"runtime"
	"strconv"
	"strings"
	"sync"

	ccxt "github.com/ccxt/ccxt/go/v4"
	ccxtPrediction "github.com/ccxt/ccxt/go/v4/prediction"
	ccxtPro "github.com/ccxt/ccxt/go/v4/pro"
)

const (
	LANG                 = "GO"
	EXT                  = "go"
	NEW_LINE             = "\n"
	PROXY_TEST_FILE_NAME = ""
	IS_SYNCHRONOUS       = false
	ROOT_DIR             = "/../"
	// TEST_METHODS         = map[string]any{}
)

func AuthenticationError(v ...any) error {
	return ccxt.AuthenticationError(v)
}

func ExchangeError(v ...any) error {
	return ccxt.ExchangeError(v)
}

func NotSupported(v ...any) error {
	return ccxt.NotSupported(v)
}

func OnMaintenance(v ...any) error {
	return ccxt.OnMaintenance(v)
}

func ExchangeNotAvailable(v ...any) error {
	return ccxt.ExchangeNotAvailable(v)
}

func OperationFailed(v ...any) error {
	return ccxt.OperationFailed(v)
}

func InvalidProxySettings(v ...any) error {
	return ccxt.InvalidProxySettings(v)
}

func ArgumentsRequired(v ...any) error {
	return ccxt.ArgumentsRequired(v)
}

func InvalidNonce(v ...any) error {
	return ccxt.InvalidNonce(v)
}

func Error(v ...any) error {
	return ccxt.NewError("Exception", v...)
}

func NetworkError(v ...any) error {
	return ccxt.NetworkError(v)
}

func SetFetchResponse(exchange ccxt.ICoreExchange, response any) ccxt.ICoreExchange {
	exchange.SetFetchResponse(response)
	return exchange
}

// SetFetchResponseByUrl serves a body per url fragment for methods that call
// several endpoints; one shared body cannot cover two endpoints of different
// declared shapes.
func SetFetchResponseByUrl(exchange ccxt.ICoreExchange, responsesByUrl any) ccxt.ICoreExchange {
	exchange.SetFetchResponseByUrl(responsesByUrl)
	return exchange
}

// wsClientProvider is satisfied by every core exchange through the embedded
// BaseExchange — used by the static ws tests to reach the ws client
type wsClientProvider interface {
	Client(url any) *ccxt.WSClient
}

func SetupWsMockTransport(exchange ccxt.ICoreExchange, url any) ccxt.ICoreExchange {
	// put the ws client for the given url into an "already connected" state
	// with a transport stub, so watch* methods never open a real socket;
	// everything above the socket (subscriptions, futures, caches, message
	// routing) runs unmodified
	client := exchange.(wsClientProvider).Client(url)
	client.StartedConnecting = true
	client.IsMock = true
	client.IsConnected = true
	client.Connected.(*ccxt.Future).Resolve(url)
	return exchange
}

func InjectWsMessage(exchange ccxt.ICoreExchange, url any, message any) {
	// feed one already-json-parsed frame into the exchange's ws message
	// handler - the same entry point the real transport invokes
	client := exchange.(wsClientProvider).Client(url)
	// a panicking handler must fail the pending watch instead of hanging it
	defer func() {
		if r := recover(); r != nil {
			client.Reject(ccxt.RecoveredError(r))
			panic(r)
		}
	}()
	client.DispatchMessage(client, message)
}

func GetWsSentMessages(exchange ccxt.ICoreExchange, url any) []any {
	// the frames the exchange sent over the mocked transport, already parsed
	client := exchange.(wsClientProvider).Client(url)
	return client.MockSent()
}

func WsClientHasPendingFutures(exchange ccxt.ICoreExchange, url any) bool {
	// whether the watch flow is currently awaiting a message - the frame
	// injector polls this instead of relying on a fixed head-start sleep
	client := exchange.(wsClientProvider).Client(url)
	return client.PendingFutureCount() > 0
}

var wsCompletedClientsMu sync.Mutex
var wsCompletedClients = map[any]bool{}

func MarkWsTestCompleted(exchange ccxt.ICoreExchange, url any) {
	// the watch side of a static ws test flags completion here so the frame
	// injector's rejection loop knows it can stop
	client := exchange.(wsClientProvider).Client(url)
	wsCompletedClientsMu.Lock()
	defer wsCompletedClientsMu.Unlock()
	wsCompletedClients[client] = true
}

func IsWsTestCompleted(exchange ccxt.ICoreExchange, url any) bool {
	client := exchange.(wsClientProvider).Client(url)
	wsCompletedClientsMu.Lock()
	defer wsCompletedClientsMu.Unlock()
	return wsCompletedClients[client]
}

func RejectPendingWsFutures(exchange ccxt.ICoreExchange, url any) {
	// reject any futures the injected frames did not resolve, so a broken
	// fixture fails the test instead of hanging it; resolved futures are
	// already removed from the futures map, so only pending ones remain
	client := exchange.(wsClientProvider).Client(url)
	client.Reject(ccxt.ExchangeError("static ws test: the injected messages did not resolve the watch future"))
}

func GetCliArgValue(arg any) bool {
	argStr := fmt.Sprintf("%v", arg) // Convert the argument to its string representation
	for _, v := range os.Args {
		if v == argStr {
			return true
		}
	}
	return false
}

func GetCliPositionalArg(index int) *string {
	index++
	var filteredArgs []string
	for _, arg := range os.Args {
		if !strings.HasPrefix(arg, "--") {
			filteredArgs = append(filteredArgs, arg)
		}
	}
	if len(filteredArgs) > index {
		return &filteredArgs[index]
	}
	return nil
}

func GetCliPositionalArgString(index int) *string {
	index++
	var filteredArgs []string
	for _, arg := range os.Args {
		if !strings.HasPrefix(arg, "--") {
			filteredArgs = append(filteredArgs, arg)
		}
	}
	if len(filteredArgs) > index {
		val := filteredArgs[index]
		return &val
	}
	return nil
}

func ConvertAscii(input any) any {
	return input
}

func GetTestName(str string) string {
	return str
}

// dump function to print passed arguments
func Dump(args ...any) {
	fmt.Println(args...)
}

// convertAscii function (stub)
// func ConvertAscii(input any) any {
// 	return input
// }

// // getTestName function to return the input as is
// func GetTestName(str any) any {
// 	return str
// }

// ioFileExists function to check if a file exists
func IoFileExists(path any) bool {
	switch p := path.(type) {
	case string:
		_, err := os.Stat(p)
		return !os.IsNotExist(err)
	default:
		log.Fatal("ioFileExists expects a string")
		return false
	}
}

// ioFileRead function to read a file and optionally decode its content
func IoFileRead(path any, decode ...any) any {
	var shouldDecode bool
	if len(decode) > 0 {
		shouldDecode = decode[0].(bool)
	}

	switch p := path.(type) {
	case string:
		content, err := ioutil.ReadFile(p)
		if err != nil {
			log.Fatal(err)
		}

		if shouldDecode {
			var result any
			err := json.Unmarshal(content, &result)
			if err != nil {
				log.Fatal(err)
			}
			return result
		}
		var result any
		_ = json.Unmarshal(content, &result)
		return result
	default:
		log.Fatal("ioFileRead expects a string for the path")
		return nil
	}
}

// ioDirRead function to read directory contents
func IoDirRead(path any) []string {
	switch p := path.(type) {
	case string:
		files, err := ioutil.ReadDir(p)
		if err != nil {
			log.Fatal(err)
		}

		var fileNames []string
		for _, file := range files {
			fileNames = append(fileNames, file.Name())
		}
		return fileNames
	default:
		log.Fatal("ioDirRead expects a string")
		return nil
	}
}

// callMethodSync function (empty in JS)
func CallMethodSync(testFiles2 any, methodName2 any, exchange any, skippedProperties any, args any) any {
	// Empty in Go, just returning
	return nil
}

// func CallMethod(testFiles2 any, methodName2 any, exchange any, skippedProperties any, args2 any) <-chan any {
// 	testFiles := testFiles2.(map[string]any)
// 	methodName := methodName2.(string)
// 	args := args2.([]any)
// 	method := reflect.ValueOf(testFiles[methodName])
// 	in := make([]reflect.Value, len(args))
// 	for i, arg := range args {
// 		in[i] = reflect.ValueOf(arg)
// 	}
// 	method.Call(in)
// 	return nil
// }

func CallMethod(testFiles2 any, methodName2 any, exchange any, skippedProperties any, args2 any) <-chan ccxt.AsyncResult[any] {
	// Create the return channel
	ch := make(chan ccxt.AsyncResult[any], 1)

	go func() {
		defer close(ch)
		defer ReturnPanicError(ch)

		testFiles := testFiles2.(map[string]any)
		methodName := methodName2.(string)

		// Assert args2 to []any, or default to an empty slice if nil
		var args []any
		if args2 != nil {
			args = args2.([]any)
		} else {
			args = []any{}
		}

		// Retrieve the function from testFiles; prediction venues use the outcome-keyed
		// shims (test.prediction.go) since their typed methods don't satisfy ccxt.IFetch*
		method, exists := testFiles[methodName]
		if predictionMethod, isPredictionMethod := PredictionFunctionsMap[methodName]; isPredictionMethod && exists && isPredictionExchange(exchange) {
			method = predictionMethod
		}
		if !exists {
			ch <- ccxt.AsyncResult[any]{Err: fmt.Errorf("panic:method %s not found in testFiles", methodName)}
			return
		}

		// Convert the method to a reflect.Value
		methodVal := reflect.ValueOf(method)
		if methodVal.Kind() != reflect.Func {
			// Return an error if the item is not a function
			ch <- ccxt.AsyncResult[any]{Err: fmt.Errorf("%s is not a function", methodName)}
			return
		}

		// Prepare the input arguments, starting with exchange and skippedProperties
		if skippedProperties == nil && methodVal.Type().NumIn() > 1 && methodVal.Type().In(1).Kind() == reflect.Map {
			skippedProperties = map[string]any{}
		}
		in := []reflect.Value{reflect.ValueOf(exchange), reflect.ValueOf(skippedProperties)}
		for _, arg := range args {
			// a symbol or outcome read with a Safe* reader is a *string; a test taking `string` gets its value
			if s, isPtr := arg.(*string); isPtr && s != nil && len(in) < methodVal.Type().NumIn() && methodVal.Type().In(len(in)).Kind() == reflect.String {
				arg = *s
			}
			in = append(in, reflect.ValueOf(arg))
		}

		// Check if the number of arguments matches the function's requirements
		if methodVal.Type().NumIn() != len(in) {
			ch <- ccxt.AsyncResult[any]{Err: fmt.Errorf("panic:method %s requires %d arguments, but %d were provided", methodName, methodVal.Type().NumIn(), len(in))}
			return
		}

		// Call the method and capture the results
		res := methodVal.Call(in)

		if len(res) > 0 && res[0].Kind() == reflect.Chan {
			resultChan := res[0]
			for {
				val, ok := resultChan.Recv()
				if !ok {
					break // result channel is closed
				}
				if outcome, isOutcome := val.Interface().(ccxt.UntypedOutcome); isOutcome {
					ch <- ccxt.AsyncResult[any]{Value: VacantAsNil(outcome.Untyped()), Err: outcome.Failure()}
				} else {
					ch <- ccxt.AsyncResult[any]{Value: val.Interface()}
				}
			}
			// close(ch) // close the output channel after all values are received
			return
		} else if len(res) > 0 {
			ch <- ccxt.AsyncResult[any]{Value: res[0].Interface()}
		} else {
			ch <- ccxt.AsyncResult[any]{}
		}
	}()

	return ch
}

// func CallMethod(testFiles2 any, methodName2 any, exchange any, skippedProperties any, args2 any) <-chan any {
// 	// Cast parameters to their expected types
// 	ch := make(chan any)
// 	go func() {
// 		defer close(ch)
// 		defer ReturnPanicError(ch)
// 		testFiles := testFiles2.(map[string]any)
// 		methodName := methodName2.(string)

// 		// Assert args2 to []any, or default to an empty slice if nil
// 		var args []any
// 		if args2 != nil {
// 			args = args2.([]any)
// 		} else {
// 			args = []any{}
// 		}

// 		// Retrieve the function from testFiles
// 		method, exists := testFiles[methodName]
// 		if !exists {
// 			ch <- fmt.Errorf("panic:method %s not found in testFiles", methodName)
// 		}

// 		// Convert the method to a reflect.Value
// 		methodVal := reflect.ValueOf(method)
// 		if methodVal.Kind() != reflect.Func {
// 			// Return an error if the item is not a function
// 			ch <- fmt.Errorf("%s is not a function", methodName)
// 		}

// 		// Prepare the input arguments, starting with exchange and skippedProperties
// 		in := []reflect.Value{reflect.ValueOf(exchange), reflect.ValueOf(skippedProperties)}
// 		for _, arg := range args {
// 			in = append(in, reflect.ValueOf(arg))
// 		}

// 		// Check if the number of arguments matches the function's requirements
// 		if methodVal.Type().NumIn() != len(in) {
// 			ch <- fmt.Errorf("panic:method %s requires %d arguments, but %d were provided", methodName, methodVal.Type().NumIn(), len(in))
// 		}

// 		// Call the method and capture the results
// 		result := methodVal.Call(in)

// 		// Create a channel to return the single result
// 		if len(result) > 0 {
// 			// Send the first result if available
// 			ch <- result[0].Interface()
// 		} else {
// 			// Send nil if no result is returned
// 			ch <- nil
// 		}
// 	}()

// 	return ch
// }

// callExchangeMethodDynamically function to call exchange methods dynamically
func CallExchangeMethodDynamically(exchange any, methodName2 any, args2 any) <-chan ccxt.AsyncResult[any] {
	arg := args2.([]any)
	ch := make(chan ccxt.AsyncResult[any])
	go func() {
		defer close(ch)
		defer ReturnPanicError(ch)
		exchangeType := exchange.(ccxt.ICoreExchange)
		exchangeType.WarmUpCache()
		arg = coerceArgs(exchange, methodName2.(string), arg)
		res := <-exchangeType.CallInternal(methodName2.(string), arg...)
		res.Value = DetypeForComparison(res.Value)
		ch <- res
	}()
	return ch
}

// unified structs a core may return instead of a map (grows with each struct-typed family)
var detypedStructs = map[reflect.Type]bool{
	reflect.TypeOf(ccxt.Ticker{}): true,
	reflect.TypeOf(ccxt.Order{}):  true,
	reflect.TypeOf(ccxt.Trade{}):  true,
	reflect.TypeOf(ccxt.Fee{}):    true,
}

// VacantAsNil reads an absent typed result (zero struct, nil or empty typed map/slice) as nil,
// matching the undefined the static fixtures store.
func VacantAsNil(value any) any {
	rv := reflect.ValueOf(value)
	switch rv.Kind() {
	case reflect.Invalid:
		return nil
	case reflect.Struct:
		if rv.IsZero() {
			return nil
		}
	case reflect.Ptr, reflect.Map, reflect.Slice:
		if rv.IsNil() {
			return nil
		}
		if _, isOhlcvs := value.(map[string]map[string][]ccxt.OHLCV); isOhlcvs && rv.Len() == 0 {
			return nil
		}
	}
	return value
}

// detypedLists: list-of-struct results onto the []any of maps the fixtures store.
var detypedLists = map[reflect.Type]func(any) any{
	reflect.TypeOf([]ccxt.Trade(nil)):                func(v any) any { return ccxt.TradesToList(v.([]ccxt.Trade)) },
	reflect.TypeOf([]ccxt.Order(nil)):                func(v any) any { return ccxt.OrdersToList(v.([]ccxt.Order)) },
	reflect.TypeOf([]ccxt.OHLCV(nil)):                func(v any) any { return ccxt.OHLCVsToList(v.([]ccxt.OHLCV)) },
	reflect.TypeOf([]ccxt.Position(nil)):             func(v any) any { return ccxt.PositionsToList(v.([]ccxt.Position)) },
	reflect.TypeOf([]ccxt.Transaction(nil)):          func(v any) any { return ccxt.TransactionsToList(v.([]ccxt.Transaction)) },
	reflect.TypeOf([]ccxt.LedgerEntry(nil)):          func(v any) any { return ccxt.LedgerEntriesToList(v.([]ccxt.LedgerEntry)) },
	reflect.TypeOf([]ccxt.DepositAddress(nil)):       func(v any) any { return ccxt.DepositAddressesToList(v.([]ccxt.DepositAddress)) },
	reflect.TypeOf([]ccxt.TransferEntry(nil)):        func(v any) any { return ccxt.TransferEntriesToList(v.([]ccxt.TransferEntry)) },
	reflect.TypeOf([]ccxt.OpenInterest(nil)):         func(v any) any { return ccxt.OpenInterestsToList(v.([]ccxt.OpenInterest)) },
	reflect.TypeOf([]ccxt.Conversion(nil)):           func(v any) any { return ccxt.ConversionsToList(v.([]ccxt.Conversion)) },
	reflect.TypeOf([]ccxt.Liquidation(nil)):          func(v any) any { return ccxt.LiquidationsToList(v.([]ccxt.Liquidation)) },
	reflect.TypeOf([]ccxt.BorrowInterest(nil)):       func(v any) any { return ccxt.BorrowInterestsToList(v.([]ccxt.BorrowInterest)) },
	reflect.TypeOf([]ccxt.FundingHistory(nil)):       func(v any) any { return ccxt.FundingHistoriesToList(v.([]ccxt.FundingHistory)) },
	reflect.TypeOf([]ccxt.FundingRateHistory(nil)):   func(v any) any { return ccxt.FundingRateHistoriesToList(v.([]ccxt.FundingRateHistory)) },
	reflect.TypeOf([]ccxt.LeverageTier(nil)):         func(v any) any { return ccxt.LeverageTiersToList(v.([]ccxt.LeverageTier)) },
	reflect.TypeOf([]ccxt.MarginModification(nil)):   func(v any) any { return ccxt.MarginModificationsToList(v.([]ccxt.MarginModification)) },
	reflect.TypeOf([]ccxt.LongShortRatio(nil)):       func(v any) any { return ccxt.LongShortRatiosToList(v.([]ccxt.LongShortRatio)) },
	reflect.TypeOf([]ccxt.ADL(nil)):                  func(v any) any { return ccxt.ADLsToList(v.([]ccxt.ADL)) },
	reflect.TypeOf([]ccxt.Account(nil)):              func(v any) any { return ccxt.AccountsToList(v.([]ccxt.Account)) },
	reflect.TypeOf([]ccxt.PredictionOrder(nil)):      func(v any) any { return ccxt.PredictionOrdersToList(v.([]ccxt.PredictionOrder)) },
	reflect.TypeOf([]ccxt.PredictionTrade(nil)):      func(v any) any { return ccxt.PredictionTradesToList(v.([]ccxt.PredictionTrade)) },
	reflect.TypeOf([]ccxt.PredictionPosition(nil)):   func(v any) any { return ccxt.PredictionPositionsToList(v.([]ccxt.PredictionPosition)) },
	reflect.TypeOf([]ccxt.PredictionEvent(nil)):      func(v any) any { return ccxt.PredictionEventsToList(v.([]ccxt.PredictionEvent)) },
	reflect.TypeOf([]ccxt.PredictionSettlement(nil)): func(v any) any { return ccxt.PredictionSettlementsToList(v.([]ccxt.PredictionSettlement)) },
	reflect.TypeOf([]ccxt.MarketInterface(nil)):      func(v any) any { return ccxt.MarketInterfacesToList(v.([]ccxt.MarketInterface)) },
	reflect.TypeOf([]map[string]any(nil)):            func(v any) any { return ccxt.MapSliceToList(v.([]map[string]any)) },
	reflect.TypeOf([]string(nil)):                    func(v any) any { return ccxt.StringSliceToList(v.([]string)) },
}

// DetypeForComparison projects unified Go structs (Ticker, ...) and containers of them onto
// the map shape the static fixtures store: lowerCamel keys, nil pointers dropped, Info as "info".
func DetypeForComparison(value any) any {
	if value == nil {
		return nil
	}
	if ob, isOb := value.(ccxt.OrderBook); isOb {
		return ccxt.OrderBookToMap(ob)
	}
	if ob3, isOb3 := value.(ccxt.OrderBookL3); isOb3 {
		return ccxt.OrderBookL3ToMap(ob3)
	}
	if dwf, isDwf := value.(ccxt.DepositWithdrawFee); isDwf {
		return ccxt.DepositWithdrawFeeToMap(dwf)
	}
	if bals, isBals := value.(ccxt.Balances); isBals {
		return ccxt.BalancesToMap(bals)
	}
	if lt, isLt := value.(ccxt.LeverageTiers); isLt {
		return ccxt.LeverageTiersToMap(lt)
	}
	if pob, isPob := value.(ccxt.PredictionOrderBook); isPob {
		return ccxt.PredictionOrderBookToMap(pob)
	}
	if mi, isMi := value.(ccxt.MarketInterface); isMi {
		return ccxt.MarketInterfaceToMap(mi)
	}
	if cur, isCur := value.(ccxt.Currency); isCur {
		return ccxt.CurrencyToMap(cur)
	}
	if curs, isCurs := value.(ccxt.Currencies); isCurs {
		return ccxt.CurrenciesToMap(curs)
	}
	if ohlcvs, isOhlcvs := value.(map[string]map[string][]ccxt.OHLCV); isOhlcvs {
		return DetypeForComparison(ccxt.OHLCVForSymbolsMapToMap(ohlcvs))
	}
	rv := reflect.ValueOf(value)
	if toList, isList := detypedLists[rv.Type()]; isList && !rv.IsNil() {
		return DetypeForComparison(toList(value))
	}
	switch rv.Kind() {
	case reflect.Ptr:
		if rv.IsNil() {
			return nil
		}
		if rv.Elem().Kind() == reflect.Struct && !detypedStructs[rv.Elem().Type()] {
			return value
		}
		return DetypeForComparison(rv.Elem().Interface())
	case reflect.Struct:
		if !detypedStructs[rv.Type()] {
			return value
		}
		out := map[string]any{}
		for i := 0; i < rv.NumField(); i++ {
			field := rv.Type().Field(i)
			if !field.IsExported() {
				continue
			}
			fv := rv.Field(i)
			if (fv.Kind() == reflect.Ptr || fv.Kind() == reflect.Map || fv.Kind() == reflect.Slice || fv.Kind() == reflect.Interface) && fv.IsNil() {
				if field.Name != "Info" {
					out[strings.ToLower(field.Name[:1])+field.Name[1:]] = nil
				}
				continue
			}
			if fv.Kind() == reflect.Ptr {
				fv = fv.Elem()
			}
			detyped := DetypeForComparison(fv.Interface())
			if fv.Kind() == reflect.Struct && fv.Type() == reflect.TypeOf(ccxt.Fee{}) {
				if m, isMap := detyped.(map[string]any); isMap {
					vacant := true
					for _, mv := range m {
						if mv != nil {
							vacant = false
							break
						}
					}
					if vacant {
						detyped = nil
					}
				}
			}
			out[strings.ToLower(field.Name[:1])+field.Name[1:]] = detyped
		}
		if _, isTx := value.(ccxt.Transaction); isTx {
			out["txid"] = out["txId"]
			delete(out, "txId")
		}
		if l, isLimits := value.(ccxt.Limits); isLimits && l.Market == nil {
			delete(out, "market")
		}
		if _, isPos := value.(ccxt.Position); isPos {
			for _, k := range []string{"timestamp", "lastUpdateTimestamp"} {
				if f, isFloat := out[k].(float64); isFloat && f == float64(int64(f)) {
					out[k] = int64(f)
				}
			}
		}
		return out
	case reflect.Map:
		if rv.Type().Key().Kind() != reflect.String || rv.IsNil() {
			return value
		}
		out := map[string]any{}
		for _, k := range rv.MapKeys() {
			out[k.String()] = DetypeForComparison(rv.MapIndex(k).Interface())
		}
		return out
	case reflect.Slice:
		if k := rv.Type().Elem().Kind(); rv.IsNil() || (k != reflect.Struct && k != reflect.Interface && k != reflect.Map && k != reflect.String && k != reflect.Ptr) {
			return value
		}
		out := make([]any, rv.Len())
		for i := 0; i < rv.Len(); i++ {
			out[i] = DetypeForComparison(rv.Index(i).Interface())
		}
		return out
	}
	return value
}

// coerceArgs converts fixture string args to int64 where the method's parameter is int64
// and the string is exactly an integer, and numeric args to text where it is a string.
func coerceArgs(exchange any, methodName string, args []any) []any {
	name := methodName
	if len(name) > 0 {
		name = strings.ToUpper(name[:1]) + name[1:]
	}
	method := reflect.ValueOf(exchange).MethodByName(name + "Async")
	if !method.IsValid() {
		method = reflect.ValueOf(exchange).MethodByName(name)
	}
	if !method.IsValid() {
		return args
	}
	methodType := method.Type()
	fixed := methodType.NumIn()
	if methodType.IsVariadic() {
		fixed--
	}
	result := append([]any{}, args...)
	for k := 0; k < fixed && k < len(result); k++ {
		if methodType.In(k).Kind() == reflect.String {
			switch num := result[k].(type) {
			case float64:
				result[k] = strconv.FormatFloat(num, 'f', -1, 64)
			case int:
				result[k] = strconv.Itoa(num)
			case int64:
				result[k] = strconv.FormatInt(num, 10)
			}
			continue
		}
		str, isString := result[k].(string)
		if !isString || methodType.In(k).Kind() != reflect.Int64 {
			continue
		}
		if i, err := strconv.ParseInt(str, 10, 64); err == nil && strconv.FormatInt(i, 10) == str {
			result[k] = i
		}
	}
	return result
}

// callExchangeMethodDynamicallySync function that throws an error
func CallExchangeMethodDynamicallySync(exchange any, methodName2 any, args any) error {
	return fmt.Errorf("this function shouldn't be called, only async functions apply here")
}

// callOverridenMethod function to call an overridden method dynamically
func CallOverridenMethod(exchange any, methodName string, args []any) any {
	// return callExchangeMethodDynamically(exchange, methodName, args)
	return nil
}

// exceptionMessage function to generate a formatted error message
func ExceptionMessage(exc any) string {
	// switch e := exc.(type) {
	// case error:
	// 	return fmt.Sprintf("[%T] %s", e, e.Error())
	// default:
	// 	return "[Unknown Error] No error message available"
	// }
	return fmt.Sprintf("%v", exc)
}

// getRootException function (stub)
func GetRootException(exc any) any {
	return exc
}

// exitScript function to exit the program
func ExitScript(code any) {
	switch c := code.(type) {
	case int:
		os.Exit(c)
	default:
		os.Exit(0) // default exit code
	}
}

// getExchangeProp function to retrieve a property from exchange
func GetExchangeProp(exchange2 any, prop2 any, defaultValue ...any) any {
	exchange := exchange2.(ccxt.ICoreExchange)
	res := exchange.GetProperty(exchange, prop2)
	if res != nil {
		return res
	}
	// Go struct fields are exported PascalCase (WalletAddress, RequiredCredentials, ...) while the
	// harness reads camelCase names — retry capitalized, like SetExchangeProp does. An empty string
	// is the zero value of an unset string field, which the harness treats as "not set" (undefined in ts)
	if propName, ok := prop2.(string); ok && propName != "" {
		capitalized := strings.ToUpper(propName[:1]) + propName[1:]
		if capitalized != propName {
			res = exchange.GetProperty(exchange, capitalized)
			if str, isStr := res.(string); isStr && str == "" {
				res = nil
			}
			if res != nil {
				return res
			}
		}
	}
	if len(defaultValue) > 0 {
		return defaultValue[0]
	}
	return nil
}

// setExchangeProp function to set a property on exchange
func SetExchangeProp(exchange2 any, prop2 any, value any) {
	exchange := exchange2.(ccxt.ICoreExchange)
	propName, ok := prop2.(string)
	if !ok || propName == "" {
		return
	}
	// Go struct fields are exported PascalCase (WalletAddress, ApiKey, PrivateKey, ...) while the
	// harness passes camelCase keys from keys.local.json — capitalize so FieldByName matches
	capitalized := strings.ToUpper(propName[:1]) + propName[1:]
	exchange.SetProperty(exchange, capitalized, value)
}

// unCamelCase function (basic stub)
func UnCamelCase(str string) string {
	return str // Implement actual unCamelCase logic here
}

// initExchange function to initialize an exchange (stub)
func InitExchange(exchangeId any, options ...any) ccxt.ICoreExchange {
	var exchangeOptions any = nil
	var ws bool = false
	if len(options) > 0 {
		exchangeOptions = options[0]
		if len(options) > 1 {
			if b, ok := options[1].(bool); ok {
				ws = b
			}
		}
	}
	if exchangeOptions == nil {
		exchangeOptions = make(map[string]any)
	}
	var instance ccxt.ICoreExchange
	var success bool = true
	if ws {
		// prediction exchanges carry their watch* methods on the prediction package (go/v4/prediction),
		// there is no prediction-pro variant, so under --prediction route WS there too
		if GetCliArgValue("--prediction") {
			instance, success = ccxtPrediction.DynamicallyCreateInstance(exchangeId.(string), exchangeOptions.(map[string]any))
		} else {
			instance, success = ccxtPro.DynamicallyCreateInstance(exchangeId.(string), exchangeOptions.(map[string]any))
		}
	} else {
		// the --prediction flag forces the prediction-markets package (go/v4/prediction) for
		// ids present in both (e.g. hyperliquid); otherwise regular ccxt wins, prediction is fallback
		forcePrediction := GetCliArgValue("--prediction")
		if forcePrediction {
			instance, success = ccxtPrediction.DynamicallyCreateInstance(exchangeId.(string), exchangeOptions.(map[string]any))
			if !success {
				// ids not in the prediction package (e.g. the base "Exchange" used for utility calls)
				// fall back to regular ccxt so the harness can still construct them under --prediction
				instance, success = ccxt.DynamicallyCreateInstance(exchangeId.(string), exchangeOptions.(map[string]any))
			}
		} else {
			instance, success = ccxt.DynamicallyCreateInstance(exchangeId.(string), exchangeOptions.(map[string]any))
			if !success {
				instance, success = ccxtPrediction.DynamicallyCreateInstance(exchangeId.(string), exchangeOptions.(map[string]any))
			}
		}
	}
	// instance, success := ccxt.DynamicallyCreateInstance(exchangeId.(string), exchangeOptions.(map[string]any))
	if !success {
		return nil
	}
	globalSettings, _ := exchangeOptions.(map[string]any)
	globalOptions, _ := globalSettings["options"].(map[string]any)
	if globalOptions == nil {
		globalOptions = map[string]any{}
	}
	instance.ExtendExchangeOptions(globalOptions)
	return instance
}

// importTestFile function (stub for importing test files)
func ImportTestFile(filePath any) any {
	// In Go, dynamic import is not straightforward
	return nil
}

// getTestFilesSync function (empty in JS)
func GetTestFilesSync(properties any, ws any) map[string]any {
	// Empty in Go, just returning
	return nil
}

// // getTestFiles function to dynamically retrieve test files (stub)
// func GetTestFiles(properties any, ws any) <-chan any {
// 	// Dynamically get test files logic (stub)
// 	return nil
// }

func GetTestFiles(properties2 any, ws bool) <-chan map[string]any {
	properties := properties2.([]string)
	_ = properties
	_ = ws

	ch := make(chan map[string]any)
	go func() {

		defer close(ch)

		// for _, key := range properties {
		// 	var testFilePath string
		// 	if !ws {
		// 		testFilePath = filepath.Join(ROOT_DIR, "go/tests/base/test."+key+".go")
		// 	} else {
		// 		// testFilePath = filepath.Join(ROOT_DIR, "cs/tests/Generated/Exchange/Ws/test."+key+".cs")
		// 	}

		// 	if IoFileExists(testFilePath) {
		// 		methodName := "Test" + strings.Title(key) // Go equivalent to key.Substring(0, 1).ToUpper() + key.Substring(1)
		// 		method := reflect.ValueOf(base).MethodByName(methodName)
		// 		// method := reflect.ValueOf(&TestMethods{}).MethodByName(methodName)
		// 		// if method.IsValid() {
		// 		// 	testFiles[key] = method.Interface()
		// 		// }
		// 	}
		// }
		if ws {
			ch <- WsFunctionsMap
		} else {
			ch <- FunctionsMap
		}
	}()
	return ch
}

func IsNullValue(value any) bool {
	return value == nil
}

func Close(exchange any) <-chan bool {
	ch := make(chan bool)
	close(ch)
	return ch
}

func IsSync() bool {
	return false
}

func GetLang() string {
	return LANG
}

func GetExt() string {
	return EXT
}

func GetRootDir() string {
	dir, err := os.Getwd()
	if err != nil {
		return ""
	}
	if strings.HasSuffix(dir, "/ccxt") {
		return dir + "/"
	}
	if strings.HasSuffix(dir, "/tests") {
		return dir + ROOT_DIR + ROOT_DIR
	}

	res := dir + ROOT_DIR
	return res
}

func splitEnv(env string) [2]string {
	var pair [2]string
	for i := range env {
		if env[i] == '=' {
			pair[0] = env[:i]
			pair[1] = env[i+1:]
			break
		}
	}
	return pair
}

// GetEnvVars returns the environment as map[string]any, the shape map-key lookups and GetValue understand
// (a map[string]string is invisible to map[string]any assertions, which silently disabled --loadKeys)
func GetEnvVars() map[string]any {
	envMap := make(map[string]any)
	for _, env := range os.Environ() {
		pair := splitEnv(env)
		envMap[pair[0]] = pair[1]
	}
	return envMap
}

func IsWindows() bool { return runtime.GOOS == "windows" }
func IsLinux() bool   { return runtime.GOOS == "linux" }
func IsAmd64() bool   { return runtime.GOARCH == "amd64" }
