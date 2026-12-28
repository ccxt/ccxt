package exchanges

// DydxLoadProtosUnsupportedMessage is the error message returned when dYdX proto loading is requested in Go.
const DydxLoadProtosUnsupportedMessage = "Dydx currently does not support transfer asset in Go language"

// ToDydxLong converts a numeric string into a dYdX uint64 representation (not yet implemented in Go).
func ToDydxLong(numStr any) any {
	return nil
}

// RetrieveDydxCredentials derives dYdX signing credentials from entropy (not yet implemented in Go).
func RetrieveDydxCredentials(entropy any) any {
	return nil
}

// EncodeDydxTxForSimulation encodes a dYdX transaction for simulation (not yet implemented in Go).
func EncodeDydxTxForSimulation(
	message any,
	memo any,
	sequence any,
	publicKey any) any {
	return nil
}

// EncodeDydxTxForSigning encodes a dYdX transaction for signing (not yet implemented in Go).
func EncodeDydxTxForSigning(
	message any,
	memo any,
	chainId any,
	account any,
	authenticators any,
	fee any) (string, map[string]any) {
	return "", nil
}

// EncodeDydxTxRaw encodes a signed dYdX transaction into raw bytes (not yet implemented in Go).
func EncodeDydxTxRaw(signDoc any, signature any) any {
	return nil
}
