package ccxt

import (
	"encoding/json"
	"fmt"

	bydfipb "github.com/ccxt/ccxt/go/v4/protoc/bydfi"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"
)

func (this *BaseExchange) DecodeBydfiSpot(message any) map[string]any {
	return decodeBydfiFrame(message, &bydfipb.PushDataV3ApiWrapper{})
}

func (this *BaseExchange) DecodeBydfiContract(message any) map[string]any {
	return decodeBydfiFrame(message, &bydfipb.ContractWrapper{})
}

func decodeBydfiFrame(message any, msg proto.Message) map[string]any {
	if err := proto.Unmarshal(message.([]byte), msg); err != nil {
		panic(fmt.Sprintf("failed to unmarshal bydfi proto message: %v", err))
	}
	jsonBytes, _ := protojson.Marshal(msg)
	var v map[string]any
	_ = json.Unmarshal(jsonBytes, &v)
	return v
}
