package base

import (
	"encoding/json"
	"fmt"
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
)

func AuthenticationError(v ...any) error  { return ccxt.AuthenticationError(v) }
func ExchangeError(v ...any) error        { return ccxt.ExchangeError(v) }
func NotSupported(v ...any) error         { return ccxt.NotSupported(v) }
func OnMaintenance(v ...any) error        { return ccxt.OnMaintenance(v) }
func ExchangeNotAvailable(v ...any) error { return ccxt.ExchangeNotAvailable(v) }
func OperationFailed(v ...any) error      { return ccxt.OperationFailed(v) }
func InvalidProxySettings(v ...any) error { return ccxt.InvalidProxySettings(v) }
func ArgumentsRequired(v ...any) error    { return ccxt.ArgumentsRequired(v) }
func InvalidNonce(v ...any) error         { return ccxt.InvalidNonce(v) }
func Error(v ...any) error                { return ccxt.NewError("Exception", v...) }
func NetworkError(v ...any) error         { return ccxt.NetworkError(v) }

func SetFetchResponse(exchange ccxt.ICoreExchange, response any) ccxt.ICoreExchange {
	exchange.SetFetchResponse(response)
	return exchange
}

func SetFetchResponseByUrl(exchange ccxt.ICoreExchange, responsesByUrl any) ccxt.ICoreExchange {
	exchange.SetFetchResponseByUrl(responsesByUrl)
	return exchange
}

type wsClientProvider interface {
	Client(url any) *ccxt.WSClient
}

func wsClient(exchange ccxt.ICoreExchange, url any) *ccxt.WSClient {
	return exchange.(wsClientProvider).Client(url)
}

func SetupWsMockTransport(exchange ccxt.ICoreExchange, url any) ccxt.ICoreExchange {
	client := wsClient(exchange, url)
	client.StartedConnecting = true
	client.IsMock = true
	client.IsConnected = true
	client.Connected.(*ccxt.Future).Resolve(url)
	return exchange
}

func InjectWsMessage(exchange ccxt.ICoreExchange, url any, message any) {
	client := wsClient(exchange, url)
	defer func() {
		if r := recover(); r != nil {
			client.Reject(ccxt.RecoveredError(r))
			panic(r)
		}
	}()
	client.DispatchMessage(client, message)
}

func GetWsSentMessages(exchange ccxt.ICoreExchange, url any) []any {
	return wsClient(exchange, url).MockSent()
}

func WsClientHasPendingFutures(exchange ccxt.ICoreExchange, url any) bool {
	return wsClient(exchange, url).PendingFutureCount() > 0
}

var (
	wsCompletedClientsMu sync.Mutex
	wsCompletedClients   = map[any]bool{}
)

func MarkWsTestCompleted(exchange ccxt.ICoreExchange, url any) {
	client := wsClient(exchange, url)
	wsCompletedClientsMu.Lock()
	defer wsCompletedClientsMu.Unlock()
	wsCompletedClients[client] = true
}

func IsWsTestCompleted(exchange ccxt.ICoreExchange, url any) bool {
	client := wsClient(exchange, url)
	wsCompletedClientsMu.Lock()
	defer wsCompletedClientsMu.Unlock()
	return wsCompletedClients[client]
}

func RejectPendingWsFutures(exchange ccxt.ICoreExchange, url any) {
	wsClient(exchange, url).Reject(ccxt.ExchangeError("static ws test: the injected messages did not resolve the watch future"))
}

func GetCliArgValue(arg any) bool {
	argStr := fmt.Sprintf("%v", arg)
	for _, v := range os.Args {
		if v == argStr {
			return true
		}
	}
	return false
}

func GetCliPositionalArg(index int) *string {
	index++
	var filtered []string
	for _, arg := range os.Args {
		if !strings.HasPrefix(arg, "--") {
			filtered = append(filtered, arg)
		}
	}
	if len(filtered) > index {
		val := filtered[index]
		return &val
	}
	return nil
}

func GetCliPositionalArgString(index int) *string { return GetCliPositionalArg(index) }
func ConvertAscii(input any) any                  { return input }

func Dump(args ...any) {
	values := make([]any, len(args))
	for i, arg := range args {
		if fields, ok := arg.(map[string]any); ok {
			record := make(map[string]any, len(fields))
			for k, value := range fields {
				record[k] = DerefScalar(value)
			}
			values[i] = record
		} else {
			values[i] = DerefScalar(arg)
		}
	}
	fmt.Println(values...)
}

func requirePath(fn string, path any) string {
	p, ok := path.(string)
	if !ok {
		log.Fatal(fn + " expects a string")
	}
	return p
}

func IoFileExists(path any) bool {
	_, err := os.Stat(requirePath("ioFileExists", path))
	return !os.IsNotExist(err)
}

func IoFileRead(path any, decode ...any) any {
	content, err := os.ReadFile(requirePath("ioFileRead", path))
	if err != nil {
		log.Fatal(err)
	}
	var result any
	if err := json.Unmarshal(content, &result); err != nil && len(decode) > 0 && decode[0].(bool) {
		log.Fatal(err)
	}
	return result
}

func IoDirRead(path any) []string {
	entries, err := os.ReadDir(requirePath("ioDirRead", path))
	if err != nil {
		log.Fatal(err)
	}
	fileNames := make([]string, 0, len(entries))
	for _, entry := range entries {
		fileNames = append(fileNames, entry.Name())
	}
	return fileNames
}

func CallMethodSync(testFiles2, methodName2, exchange, skippedProperties, args any) any { return nil }

func CallMethod(testFiles2, methodName2, exchange, skippedProperties, args2 any) <-chan ccxt.AsyncResult[any] {
	ch := make(chan ccxt.AsyncResult[any], 1)
	go func() {
		defer close(ch)
		defer ReturnPanicError(ch)
		testFiles := testFiles2.(map[string]any)
		methodName := methodName2.(string)
		var args []any
		if args2 != nil {
			args = args2.([]any)
		}
		method, exists := testFiles[methodName]
		if !exists {
			ch <- ccxt.AsyncResult[any]{Err: fmt.Errorf("panic:method %s not found in testFiles", methodName)}
			return
		}
		if predictionMethod, ok := PredictionFunctionsMap[methodName]; ok && isPredictionExchange(exchange) {
			method = predictionMethod
		}
		methodVal := reflect.ValueOf(method)
		if methodVal.Kind() != reflect.Func {
			ch <- ccxt.AsyncResult[any]{Err: fmt.Errorf("%s is not a function", methodName)}
			return
		}
		mType := methodVal.Type()
		if skippedProperties == nil && mType.NumIn() > 1 && mType.In(1).Kind() == reflect.Map {
			skippedProperties = map[string]any{}
		}
		in := []reflect.Value{reflect.ValueOf(exchange), reflect.ValueOf(skippedProperties)}
		for _, arg := range args {
			if s, isPtr := arg.(*string); isPtr && s != nil && len(in) < mType.NumIn() && mType.In(len(in)).Kind() == reflect.String {
				arg = *s
			}
			in = append(in, reflect.ValueOf(arg))
		}
		if mType.NumIn() != len(in) {
			ch <- ccxt.AsyncResult[any]{Err: fmt.Errorf("panic:method %s requires %d arguments, but %d were provided", methodName, mType.NumIn(), len(in))}
			return
		}
		res := methodVal.Call(in)
		if len(res) == 0 {
			ch <- ccxt.AsyncResult[any]{}
			return
		}
		if res[0].Kind() != reflect.Chan {
			ch <- ccxt.AsyncResult[any]{Value: res[0].Interface()}
			return
		}
		for {
			val, ok := res[0].Recv()
			if !ok {
				return
			}
			if outcome, isOutcome := val.Interface().(ccxt.UntypedOutcome); isOutcome {
				ch <- ccxt.AsyncResult[any]{Value: VacantAsNil(outcome.Untyped()), Err: outcome.Failure()}
			} else {
				ch <- ccxt.AsyncResult[any]{Value: val.Interface()}
			}
		}
	}()
	return ch
}

func CallExchangeMethodDynamically(exchange, methodName2, args2 any) <-chan ccxt.AsyncResult[any] {
	arg := args2.([]any)
	ch := make(chan ccxt.AsyncResult[any])
	go func() {
		defer close(ch)
		defer ReturnPanicError(ch)
		ex := exchange.(ccxt.ICoreExchange)
		ex.WarmUpCache()
		method := methodName2.(string)
		arg = coerceArgs(exchange, method, arg)
		res := <-ex.CallInternal(method, arg...)
		res.Value = DetypeForComparison(res.Value)
		ch <- res
	}()
	return ch
}

var (
	detypedStructs = map[reflect.Type]bool{
		reflect.TypeOf(ccxt.Ticker{}): true, reflect.TypeOf(ccxt.Order{}): true,
		reflect.TypeOf(ccxt.Trade{}): true, reflect.TypeOf(ccxt.Fee{}): true,
	}
	detypedDirect = map[reflect.Type]func(any) any{}
	detypedLists  = map[reflect.Type]func(any) any{}
)

func registerDetypers(dst map[reflect.Type]func(any) any, fns ...any) {
	for _, fn := range fns {
		fv := reflect.ValueOf(fn)
		dst[fv.Type().In(0)] = func(v any) any { return fv.Call([]reflect.Value{reflect.ValueOf(v)})[0].Interface() }
	}
}

func init() {
	registerDetypers(detypedDirect,
		ccxt.OrderBookToMap, ccxt.OrderBookL3ToMap, ccxt.DepositWithdrawFeeToMap, ccxt.BalancesToMap,
		ccxt.LeverageTiersToMap, ccxt.PredictionOrderBookToMap, ccxt.MarketInterfaceToMap,
		ccxt.CurrencyToMap, ccxt.CurrenciesToMap,
	)
	registerDetypers(detypedLists,
		ccxt.TradesToList, ccxt.OrdersToList, ccxt.OHLCVsToList, ccxt.PositionsToList, ccxt.TransactionsToList,
		ccxt.LedgerEntriesToList, ccxt.DepositAddressesToList, ccxt.TransferEntriesToList, ccxt.OpenInterestsToList,
		ccxt.ConversionsToList, ccxt.LiquidationsToList, ccxt.BorrowInterestsToList, ccxt.FundingHistoriesToList,
		ccxt.FundingRateHistoriesToList, ccxt.LeverageTiersToList, ccxt.MarginModificationsToList, ccxt.LongShortRatiosToList,
		ccxt.ADLsToList, ccxt.AccountsToList, ccxt.PredictionOrdersToList, ccxt.PredictionTradesToList,
		ccxt.PredictionPositionsToList, ccxt.PredictionEventsToList, ccxt.PredictionSettlementsToList,
		ccxt.MarketInterfacesToList, ccxt.MapSliceToList, ccxt.StringSliceToList,
	)
}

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

func isNilableValue(v reflect.Value) bool {
	switch v.Kind() {
	case reflect.Ptr, reflect.Map, reflect.Slice, reflect.Interface:
		return v.IsNil()
	}
	return false
}

func DetypeForComparison(value any) any {
	if value == nil {
		return nil
	}
	rv := reflect.ValueOf(value)
	if toMap, ok := detypedDirect[rv.Type()]; ok {
		return toMap(value)
	}
	if ohlcvs, ok := value.(map[string]map[string][]ccxt.OHLCV); ok {
		return DetypeForComparison(ccxt.OHLCVForSymbolsMapToMap(ohlcvs))
	}
	if toList, ok := detypedLists[rv.Type()]; ok && !rv.IsNil() {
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
			key := strings.ToLower(field.Name[:1]) + field.Name[1:]
			fv := rv.Field(i)
			if isNilableValue(fv) {
				if field.Name != "Info" {
					out[key] = nil
				}
				continue
			}
			if fv.Kind() == reflect.Ptr {
				fv = fv.Elem()
			}
			detyped := DetypeForComparison(fv.Interface())
			if m, ok := detyped.(map[string]any); ok && fv.Type() == reflect.TypeOf(ccxt.Fee{}) {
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
			out[key] = detyped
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
				if f, ok := out[k].(float64); ok && f == float64(int64(f)) {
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
		k := rv.Type().Elem().Kind()
		if rv.IsNil() || (k != reflect.Struct && k != reflect.Interface && k != reflect.Map && k != reflect.String && k != reflect.Ptr) {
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

func capFirst(s string) string {
	if s == "" {
		return ""
	}
	return strings.ToUpper(s[:1]) + s[1:]
}

func coerceArgs(exchange any, methodName string, args []any) []any {
	name := capFirst(methodName)
	method := reflect.ValueOf(exchange).MethodByName(name + "Async")
	if !method.IsValid() {
		method = reflect.ValueOf(exchange).MethodByName(name)
	}
	if !method.IsValid() {
		return args
	}
	mType := method.Type()
	fixed := mType.NumIn()
	if mType.IsVariadic() {
		fixed--
	}
	result := append([]any{}, args...)
	for k := 0; k < fixed && k < len(result); k++ {
		switch mType.In(k).Kind() {
		case reflect.String:
			switch num := result[k].(type) {
			case float64:
				result[k] = strconv.FormatFloat(num, 'f', -1, 64)
			case int:
				result[k] = strconv.Itoa(num)
			case int64:
				result[k] = strconv.FormatInt(num, 10)
			}
		case reflect.Int64:
			if str, ok := result[k].(string); ok {
				if i, err := strconv.ParseInt(str, 10, 64); err == nil && strconv.FormatInt(i, 10) == str {
					result[k] = i
				}
			}
		}
	}
	return result
}

func CallExchangeMethodDynamicallySync(exchange, methodName2, args any) error {
	return fmt.Errorf("this function shouldn't be called, only async functions apply here")
}

func ExceptionMessage(exc any) string { return fmt.Sprintf("%v", exc) }
func GetRootException(exc any) any    { return exc }

func ExitScript(code any) {
	if c, ok := code.(int); ok {
		os.Exit(c)
	}
	os.Exit(0)
}

func GetExchangeProp(exchange2, prop2 any, defaultValue ...any) any {
	exchange := exchange2.(ccxt.ICoreExchange)
	if res := exchange.GetProperty(exchange, prop2); res != nil {
		return res
	}
	if propName, ok := prop2.(string); ok && propName != "" {
		if capitalized := capFirst(propName); capitalized != propName {
			res := exchange.GetProperty(exchange, capitalized)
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

func SetExchangeProp(exchange2, prop2, value any) {
	if propName, ok := prop2.(string); ok && propName != "" {
		ex := exchange2.(ccxt.ICoreExchange)
		ex.SetProperty(ex, capFirst(propName), value)
	}
}

func InitExchange(exchangeId string, exchangeOptions map[string]any, wsFlags ...bool) ccxt.ICoreExchange {
	if exchangeOptions == nil {
		exchangeOptions = map[string]any{}
	}
	ws, pred := len(wsFlags) > 0 && wsFlags[0], GetCliArgValue("--prediction")
	factories := []func(string, map[string]any) (ccxt.ICoreExchange, bool){ccxt.DynamicallyCreateInstance, ccxtPrediction.DynamicallyCreateInstance}
	if ws && pred {
		factories = factories[1:]
	} else if ws {
		factories = []func(string, map[string]any) (ccxt.ICoreExchange, bool){ccxtPro.DynamicallyCreateInstance}
	} else if pred {
		factories[0], factories[1] = factories[1], factories[0]
	}
	var instance ccxt.ICoreExchange
	var ok bool
	for _, create := range factories {
		if instance, ok = create(exchangeId, exchangeOptions); ok {
			break
		}
	}
	if !ok {
		return nil
	}
	globalOptions, _ := exchangeOptions["options"].(map[string]any)
	if globalOptions == nil {
		globalOptions = map[string]any{}
	}
	instance.ExtendExchangeOptions(globalOptions)
	return instance
}

func GetTestFilesSync(properties, ws any) map[string]any { return nil }

func GetTestFiles(properties2 any, ws bool) <-chan map[string]any {
	_ = properties2.([]string)
	ch := make(chan map[string]any, 1)
	if ws {
		ch <- WsFunctionsMap
	} else {
		ch <- FunctionsMap
	}
	close(ch)
	return ch
}

func IsNullValue(value any) bool { return value == nil }

func Close(exchange any) <-chan bool {
	ch := make(chan bool)
	close(ch)
	return ch
}

func IsSync() bool    { return false }
func GetLang() string { return LANG }
func GetExt() string  { return EXT }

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
	return dir + ROOT_DIR
}

func GetEnvVars() map[string]any {
	envMap := make(map[string]any)
	for _, env := range os.Environ() {
		if k, v, ok := strings.Cut(env, "="); ok {
			envMap[k] = v
		}
	}
	return envMap
}

func IsWindows() bool { return runtime.GOOS == "windows" }
func IsLinux() bool   { return runtime.GOOS == "linux" }
func IsAmd64() bool   { return runtime.GOARCH == "amd64" }
