package cli;

import java.io.IOException;
import java.lang.reflect.Array;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.nio.file.FileSystems;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;


import com.fasterxml.jackson.core.util.DefaultIndenter;
import com.fasterxml.jackson.core.util.DefaultPrettyPrinter;
import com.fasterxml.jackson.core.util.Separators;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.ObjectWriter;
import com.fasterxml.jackson.databind.SerializationFeature;

import java.util.Arrays;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

import io.github.ccxt.errors.AuthenticationError;

// import io.github.ccxt.wrappers.Binance;
import io.github.ccxt.Exchange;
import io.github.ccxt.BaseExchange;
import io.github.ccxt.Helpers;
import io.github.ccxt.MetaData;
import io.github.ccxt.Version;


class PrettyPrinter {

    // "key": value spacing and one array element per line
    private static final ObjectWriter writer = new ObjectMapper()
            .disable(SerializationFeature.FAIL_ON_EMPTY_BEANS)
            .writer(new DefaultPrettyPrinter(Separators.createDefaultInstance()
                    .withObjectFieldValueSpacing(Separators.Spacing.AFTER))
                    .withArrayIndenter(DefaultIndenter.SYSTEM_LINEFEED_INSTANCE));

    static void prettyPrintData(Object data) {
        try {
            String json = writer.writeValueAsString(data);
            System.out.println(json);
        } catch (Exception e) {
            e.printStackTrace();
        }
    }
}


public class Main {

    public static boolean verbose = false;
    public static boolean sandbox = false;
    public static boolean demo = false;
    public static boolean noKeys = false;

    public static ArrayList<String> exchangeIds = new ArrayList<String>();

    public static String exchangesPath = FileSystems.getDefault().getPath("").toAbsolutePath() + "../../../../.." + "/exchanges.json";


    public static void InitOptions(BaseExchange instance, String[] args) {

        if (args.length > 0) {
            for (String arg : args) {
                if (arg.equals("--verbose")) {
                    verbose = true;
                    // instance.verbose = true;
                } else if (arg.equals("--sandbox")) {
                    sandbox = true;
                    instance.setSandboxMode(true);
                } else if (arg.equals("--demo")) {
                    demo = true;
                    // instance.setDemoMode(true);
                    instance.enableDemoTrading(true);
                } else if (arg.equals("--no-keys")) {
                    noKeys = true;
                }
            }
        }
    }

    public static Object[] getParamsFromArgs(String[] args) {
        ArrayList<Object> params = new ArrayList<Object>();
        if (args.length > 2) {
            for (int i = 2; i < args.length; i++) {
                var arg = args[i];
                if (arg.startsWith("{") || arg.startsWith("[")) {
                    try {
                        ObjectMapper mapper = new ObjectMapper();
                        Object json = mapper.readValue(arg, Object.class);
                        params.add(json);
                    } catch (Exception e) {
                        params.add(arg);
                    }
                } else if (arg.equals("true") || arg.equals("false")) {
                    params.add(Boolean.parseBoolean(arg));
               } else if (arg.equals("null")) {
                    params.add(null);
               } else if (arg.matches("-?\\d+")) {
                    params.add(Integer.parseInt(arg));
                } else if (arg.matches("-?\\d+\\.\\d+")) {
                    params.add(Double.parseDouble(arg));
                }
                else {
                    params.add(arg);
               }

            }
        }
        return params.toArray();
    }


    public static void setCredentials(BaseExchange instance) throws IllegalArgumentException, IllegalAccessException, IOException {
        var basePath = FileSystems.getDefault().getPath("").toAbsolutePath().toString();
        var prefix = (basePath.endsWith("cli")) ? "/../../" : "/../";
        // later files override earlier ones: keys.local.json replaces whole top-level exchange
        // entries of keys.json (shallow), matching cli/ts/helpers.ts and cs/cli/Program.cs LoadSettings
        String[] keysFileNames = { "keys.json", "keys.local.json" };

        Map<String, Object> keysJsonContent = null;
        for (String keysFileName : keysFileNames) {
            var keysJsonPath = basePath + prefix + keysFileName;
            if (!FileSystems.getDefault().getPath(keysJsonPath).toFile().exists()) {
                continue;
            }
            System.out.println("Loading credentials from: " + keysJsonPath);
            String content = new String(Files.readAllBytes(Paths.get(keysJsonPath)));
            try {
                ObjectMapper mapper = new ObjectMapper();
                Map<String, Object> fileContent = mapper.readValue(content, Map.class);
                if (keysJsonContent == null) {
                    keysJsonContent = new java.util.LinkedHashMap<>();
                }
                keysJsonContent.putAll(fileContent);
            } catch (Exception e) {
                System.out.println("Error parsing " + keysFileName + ": " + e.getMessage());
            }
        }

        // apply per-exchange "options" (non-secret config, e.g. defaultType) from keys files
        if (keysJsonContent != null && keysJsonContent.get(instance.id) instanceof Map) {
            Map<String, Object> exchangeConfig = (Map<String, Object>) keysJsonContent.get(instance.id);
            Object fileOptions = exchangeConfig.get("options");
            if (fileOptions instanceof Map) {
                System.out.println("Setting options from keys files: " + instance.id + ".options");
                // deep-merge here, extendExchangeOptions only does a shallow extend
                instance.extendExchangeOptions(deepExtend(instance.options, (Map<String, Object>) fileOptions));
            }
        }

        Map<String, Boolean> credentials = (Map<String, Boolean>) (Map<?, ?>) instance.requiredCredentials;
        if (noKeys || credentials == null) {
            return;
        }

        for (Map.Entry<String, Boolean> entry : credentials.entrySet()) {
            String key = entry.getKey();
            // attempt every declared credential, not only required ones: some exchanges (e.g.
            // polymarket) mark all credentials optional and validate at call time, but still need
            // them set from keys.json / env to function

            String instanceIdKey = instance.id;
            String credentialValue = null;

            if (keysJsonContent != null && keysJsonContent.containsKey(instanceIdKey)) {
                Map<String, Object> instanceCredentials = (Map<String, Object>)keysJsonContent.get(instanceIdKey);
                if (instanceCredentials.containsKey(key)) {
                    credentialValue = instanceCredentials.get(key).toString();
                    System.out.println("Setting credential from keys .json: " + instanceIdKey + "." + key);
                    setProperty(instance, key, credentialValue);
                    continue;
                }
            }
            String envKey = instanceIdKey.toUpperCase() + "_" + key.toUpperCase();
            // CCXT_-prefixed name takes precedence, example: CCXT_KRAKEN_APIKEY
            String prefixedValue = System.getenv("CCXT_" + envKey);
            if (prefixedValue != null && !prefixedValue.isEmpty()) {
                envKey = "CCXT_" + envKey;
                credentialValue = prefixedValue;
            } else {
                credentialValue = System.getenv(envKey);
            }

            if (credentialValue != null && credentialValue.startsWith("-----BEGIN")) {
                credentialValue = credentialValue.replace("\\n", "\n");
            }

            if (credentialValue != null) {
                System.out.println("Setting credential from ENV: " + envKey);
                setProperty(instance, key, credentialValue);
            }
        }
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> deepExtend(Map<String, Object> target, Map<String, Object> source) {
        Map<String, Object> result = new java.util.LinkedHashMap<>(target);
        for (Map.Entry<String, Object> entry : source.entrySet()) {
            Object existing = result.get(entry.getKey());
            Object incoming = entry.getValue();
            if (existing instanceof Map && incoming instanceof Map) {
                result.put(entry.getKey(), deepExtend((Map<String, Object>) existing, (Map<String, Object>) incoming));
            } else {
                result.put(entry.getKey(), incoming);
            }
        }
        return result;
    }

    private static void setProperty(BaseExchange instance, String key, String value)
            throws IllegalArgumentException, IllegalAccessException {

        Class<?> clazz = instance.getClass();
        Field field = null;

        // look for the field in this class and its superclasses
        while (clazz != null) {
            try {
                field = clazz.getDeclaredField(key);
                break; // found it
            } catch (NoSuchFieldException e) {
                clazz = clazz.getSuperclass(); // go up the hierarchy
            }
        }

        if (field != null) {
            field.setAccessible(true);
            field.set(instance, value);
        } else {
            System.out.println("No field or setter found for credential: " + key);
        }
    }

    // every exchange method has one typed signature: resolve it by name, omitted trailing args padded
    public static Object callDynamic(Object instance, String methodName, Object... args) {
        try {
            return callDynamically(instance, methodName, args);
        } catch (Exception e) {
            throw new RuntimeException("Error calling method: " + methodName, e);
        }
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private static Object callDynamically(Object obj, String name, Object[] args) {
        if (args == null) args = new Object[]{};
        Method m = findMethod(obj.getClass(), name, args.length);
        try {
            m.setAccessible(true);
            Object[] invokeArgs = m.isVarArgs() ? adaptForVarArgs(m, args) : padArgs(m, args);
            coerceArgs(m, invokeArgs);
            return m.invoke(obj, invokeArgs);
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    private static Object[] padArgs(Method m, Object[] args) {
        int n = m.getParameterCount();
        if (args.length == n) return args;
        Object[] out = Arrays.copyOf(args, n);
        Class<?>[] ptypes = m.getParameterTypes();
        for (int i = args.length; i < n; i++) {
            if (ptypes[i] == Map.class) out[i] = new java.util.HashMap<String, Object>();
        }
        return out;
    }

    private static void coerceArgs(Method m, Object[] args) {
        Class<?>[] ptypes = m.getParameterTypes();
        int count = Math.min(args.length, ptypes.length);
        for (int i = 0; i < count; i++) {
            if (args[i] == null) continue;
            Class<?> expected = ptypes[i];
            if (expected == Object.class || expected == Object[].class) continue;
            if (expected.isInstance(args[i])) continue;
            if (args[i] instanceof Number n) {
                if (expected == Long.class || expected == long.class) args[i] = n.longValue();
                else if (expected == Double.class || expected == double.class) args[i] = n.doubleValue();
                else if (expected == Integer.class || expected == int.class) args[i] = n.intValue();
                else if (expected == Float.class || expected == float.class) args[i] = n.floatValue();
            } else if (args[i] instanceof String s && (expected == Long.class || expected == Double.class)) {
                try {
                    if (expected == Long.class) args[i] = Long.parseLong(s);
                    else args[i] = Double.parseDouble(s);
                } catch (NumberFormatException ignored) {}
            }
            if (expected == String.class && !(args[i] instanceof String)) {
                args[i] = args[i] == null ? null : String.valueOf(args[i]);
            } else if (expected == java.util.List.class && args[i] instanceof Object[] arr) {
                args[i] = new ArrayList<>(Arrays.asList(arr));
            }
        }
    }

    private static Object[] adaptForVarArgs(Method m, Object[] args) {
        if (!m.isVarArgs()) return args;
        Class<?>[] ptypes = m.getParameterTypes();
        int fixedCount = ptypes.length - 1;
        Class<?> componentType = ptypes[ptypes.length - 1].getComponentType();
        Object[] invokeArgs = new Object[ptypes.length];
        for (int i = 0; i < fixedCount; i++) {
            invokeArgs[i] = (i < args.length) ? args[i] : null;
        }
        if (args.length == ptypes.length && args[fixedCount] != null && args[fixedCount].getClass().isArray()) {
            invokeArgs[fixedCount] = args[fixedCount];
            return invokeArgs;
        }
        int varCount = Math.max(0, args.length - fixedCount);
        Object varArray = Array.newInstance(componentType, varCount);
        for (int j = 0; j < varCount; j++) {
            Array.set(varArray, j, args[fixedCount + j]);
        }
        invokeArgs[fixedCount] = varArray;
        return invokeArgs;
    }

    private static Method findMethod(Class<?> cls, String name, int argCount) {
        Method best = null;
        for (Class<?> cur = cls; cur != null && best == null; cur = cur.getSuperclass()) {
            for (Method m : cur.getDeclaredMethods()) {
                if (!m.getName().equals(name) || m.isBridge() || m.isSynthetic()) continue;
                int n = m.getParameterCount();
                boolean fits = m.isVarArgs() ? argCount >= n - 1 : n >= argCount;
                if (!fits) continue;
                if (best == null || n < best.getParameterCount() || (n == best.getParameterCount() && isLooser(m, best))) {
                    best = m;
                }
            }
        }
        if (best != null) return best;
        for (Method m : cls.getMethods()) {
            if (m.getName().equals(name) && (m.isVarArgs() || m.getParameterCount() >= argCount)) return m;
        }
        throw new RuntimeException("Method not found: " + name + " with " + argCount + " args on " + cls.getName());
    }

    private static boolean isLooser(Method a, Method b) {
        int objectsA = 0, objectsB = 0;
        for (Class<?> t : a.getParameterTypes()) if (t == Object.class) objectsA++;
        for (Class<?> t : b.getParameterTypes()) if (t == Object.class) objectsB++;
        return objectsA > objectsB;
    }



//     public static void Main2() {
//         var second = new Second();
//         var res = second.createOrder(1,2,4);
// //        var exchange = new Binance();
// //        exchange.apiKey = "HEREHjhMFvuF1veWQVdUbLIy7TiCYe9fj4W6sEukmddD8TM9kPVRHMK6nS2SdV5mwE5u";
// //        exchange.secret = "Suu9pWcO9zbvVuc6cSQsVuiiw2DmmA8DgHrUfePF9s2RtaHa0zxK3eAF4MfIk7Pd";
// //        exchange.enableDemoTrading(true);
//         try {
// //            var balance = exchange.fetchBalance();
// //            System.out.println(balance);
//         } catch (Exception e) {
//             Throwable cause = e.getCause();
//             if (cause instanceof io.github.ccxt.errors.ExchangeError ae) {
//                 // throw ae; // or handle it
//                 System.out.println("Working Authentication error: " + ae.getMessage());
//             }
//             // if (e instanceof AuthenticationError) {
//             //     System.out.println("Authentication error: " + e.getMessage());
//             // } else {
//             //     System.out.println("Error fetching balance: " + e.getMessage());
//             // }
//         }
//     }

    public static void main(String[] args) throws IOException, InterruptedException {
        System.out.println("[java][" + Version.VERSION +"] CCXT CLI");
        // System.out.println("User Directory: " + userDirectory);

        // -p / --prediction forces the prediction namespace for ids that exist in both
        // (e.g. hyperliquid); prediction-only ids resolve there automatically as a fallback.
        // strip the flag so it is not mistaken for a positional method argument
        var forcePrediction = false;
        ArrayList<String> positionalArgs = new ArrayList<String>();
        for (String arg : args) {
            if (arg.equals("-p") || arg.equals("--prediction")) {
                forcePrediction = true;
            } else {
                positionalArgs.add(arg);
            }
        }
        args = positionalArgs.toArray(new String[0]);

        if (args.length < 2) {
            System.out.println("Usage: java -cp <classpath> cli.Main [--verbose] [--sandbox] [-p|--prediction] <exchange-id> [arg1 arg2 ...]");
            return;
        }

        var exchangeName = args[0];
        var methodName = args[1];

        var isWsMethod = methodName.startsWith("watch");

        var params = getParamsFromArgs(args);

        var isProExchange = MetaData.ProExchanges.contains(exchangeName);

        var instance = Exchange.dynamicallyCreateInstance(exchangeName,  null, isProExchange, forcePrediction);

        var callExpressionString = instance.id + "." + methodName + "(" + java.util.Arrays.toString(params) + ")";
        System.out.println(callExpressionString);

        try {
            InitOptions(instance, args);
            setCredentials(instance);

            if (Main.verbose) {
                instance.verbose = true;
            }
            instance.loadMarkets(false, new java.util.HashMap<String, Object>()).get();

            while (true) {
                var f = callDynamic(instance, methodName, params);
                Object response;
                if (f instanceof CompletableFuture) {
                    response =  ((CompletableFuture<?>) f).get();
                } else {
                    response = f;
                }
                PrettyPrinter.prettyPrintData(response);

                if (!isWsMethod) {
                    break;
                }
            }
       } catch (Exception e) {
        	System.out.println(e);
        }
    }
}