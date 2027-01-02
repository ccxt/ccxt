package tests;

import java.util.Arrays;
import tests.base.TestInit;
import tests.exchange.TestMain;

public class Main {
    public static String[] args = {};

    public static void main(String[] args) {
        Main.args = args;
        var argsList = Arrays.asList(args);
        var positional = argsList.stream().filter(a -> !a.startsWith("--")).toArray(String[]::new);
        System.out.println("Running tests...");
        if (argsList.contains("--baseTests")) {
            System.out.println("Running base tests...");
            new TestInit().baseTestsInit().join();
            return;
        }
        String exchangeId = positional.length > 0 ? positional[0] : null;
        String symbol = positional.length > 1 ? positional[1] : null;
        String methodName = positional.length > 2 ? positional[2] : null;
        new TestMain().init(exchangeId, symbol, methodName).join();
        // Non-daemon WS/executor threads must not keep the JVM alive after tests finish.
        System.exit(0);
    }
}
