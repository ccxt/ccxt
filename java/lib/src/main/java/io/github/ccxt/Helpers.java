package io.github.ccxt;

import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;

public class Helpers {

    // spawn tasks: the arguments are passed by value, so the call site captures no local
    public interface Task1<A> { void run(A a) throws Exception; }
    public interface Task2<A, B> { void run(A a, B b) throws Exception; }
    public interface Task3<A, B, C> { void run(A a, B b, C c) throws Exception; }
    public interface Task4<A, B, C, D> { void run(A a, B b, C c, D d) throws Exception; }
    public interface Task5<A, B, C, D, E> { void run(A a, B b, C c, D d, E e) throws Exception; }
    public interface Task6<A, B, C, D, E, F> { void run(A a, B b, C c, D d, E e, F f) throws Exception; }

    // spawnWithResult calls: same by-value binding, and the call's value is kept
    public interface Call1<A> { Object call(A a) throws Exception; }
    public interface Call2<A, B> { Object call(A a, B b) throws Exception; }
    public interface Call3<A, B, C> { Object call(A a, B b, C c) throws Exception; }
    public interface Call4<A, B, C, D> { Object call(A a, B b, C c, D d) throws Exception; }

    private interface Body { void run() throws Exception; }

    private static Runnable unchecked(Body body) {
        return () -> {
            try {
                body.run();
            } catch (Exception e) {
                throw new RuntimeException(e);
            }
        };
    }

    public static <A> Runnable task(Task1<A> f, A a) { return unchecked(() -> f.run(a)); }
    public static <A, B> Runnable task(Task2<A, B> f, A a, B b) { return unchecked(() -> f.run(a, b)); }
    public static <A, B, C> Runnable task(Task3<A, B, C> f, A a, B b, C c) { return unchecked(() -> f.run(a, b, c)); }
    public static <A, B, C, D> Runnable task(Task4<A, B, C, D> f, A a, B b, C c, D d) { return unchecked(() -> f.run(a, b, c, d)); }
    public static <A, B, C, D, E> Runnable task(Task5<A, B, C, D, E> f, A a, B b, C c, D d, E e) { return unchecked(() -> f.run(a, b, c, d, e)); }
    public static <A, B, C, D, E, F> Runnable task(Task6<A, B, C, D, E, F> f, A a, B b, C c, D d, E e, F g) { return unchecked(() -> f.run(a, b, c, d, e, g)); }

    /**
     * Block on a CompletableFuture and rethrow any wrapped ccxt error directly.
     *
     * <p>{@code CompletableFuture.join()} always wraps thrown exceptions in
     * {@link CompletionException}, which forces callers to catch the wrapper
     * and unwrap via {@code .getCause()} to discover what actually went wrong.
     * For ccxt's typed sync API we want idiomatic Java exception handling:
     *
     * <pre>{@code
     * try {
     *     Order order = binance.createOrder("BTC/USDT", "limit", "buy", 0.001, 50000.0);
     * } catch (InsufficientFunds e)     { ... }
     * catch (AuthenticationError e)     { ... }
     * catch (RateLimitExceeded e)       { ... }
     * catch (NetworkError e)            { ... }
     * catch (ExchangeError e)           { ... }
     * }</pre>
     *
     * <p>This helper unwraps the {@link CompletionException} once and rethrows
     * the underlying cause. If a transpile-generated {@code spawn()} lambda
     * wrapped the original ccxt error in a plain {@link RuntimeException} as
     * a checked-exception bridge, this peels that bridge too so the user sees
     * the original typed exception (preserving class, message, stack trace,
     * and any subclass-specific fields).
     */
    public static <T> T joinUnwrapped(CompletableFuture<T> future) {
        try {
            return future.join();
        } catch (CompletionException ce) {
            Throwable t = ce.getCause();
            // peel a transpile-bridge `new RuntimeException(_e)` wrapper that
            // some spawn() lambdas use to bridge checked exceptions — only
            // when it's the *raw* RuntimeException class (not a subclass).
            while (t != null
                    && t.getClass() == RuntimeException.class
                    && t.getCause() instanceof io.github.ccxt.errors.BaseError) {
                t = t.getCause();
            }
            if (t instanceof RuntimeException re) throw re;
            if (t instanceof Error err) throw err;
            throw ce;
        }
    }

    /**
     * Unwrap a {@link CompletionException} (and any transpile-bridge
     * {@link RuntimeException} wrappers) to expose the underlying ccxt error.
     *
     * <p>Intended for async pipelines where the user receives a {@link Throwable}
     * inside {@code .exceptionally(...)} or {@code .handle(...)} callbacks:
     *
     * <pre>{@code
     * binance.createOrderAsync("BTC/USDT", "limit", "buy", 0.001, 50000.0)
     *     .thenAccept(order -> log.info("Placed: {}", order.id()))
     *     .exceptionally(throwable -> {
     *         Throwable cause = Helpers.unwrap(throwable);
     *         return switch (cause) {
     *             case InsufficientFunds    e -> { notifyUser(e); yield null; }
     *             case AuthenticationError  e -> { refreshCredentials(); yield null; }
     *             case RateLimitExceeded    e -> { scheduleRetry(); yield null; }
     *             case NetworkError         e -> { scheduleRetry(); yield null; }
     *             case BaseError            e -> { log.error("ccxt error", e); yield null; }
     *             default -> throw new java.util.concurrent.CompletionException(cause);
     *         };
     *     });
     * }</pre>
     */
    public static Throwable unwrap(Throwable t) {
        while (t instanceof CompletionException && t.getCause() != null) {
            t = t.getCause();
        }
        // peel transpile-bridge RuntimeException wrappers
        while (t != null
                && t.getClass() == RuntimeException.class
                && t.getCause() instanceof io.github.ccxt.errors.BaseError) {
            t = t.getCause();
        }
        return t;
    }
}
