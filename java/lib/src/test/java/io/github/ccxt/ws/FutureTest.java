package io.github.ccxt.ws;

import static org.junit.jupiter.api.Assertions.*;

import java.util.concurrent.CompletionException;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.*;

class FutureTest {
    @Test void testResolveAndDoubleResolve() throws Exception {
        Future f = new Future();
        assertFalse(f.isDone());
        f.resolve("hello");
        assertTrue(f.isDone());
        assertEquals("hello", f.getFuture().get(1, TimeUnit.SECONDS));
        f.resolve("second");
        assertEquals("hello", f.getFuture().get(1, TimeUnit.SECONDS));
    }

    @Test void testRejectWithExceptionAndString() {
        Future f1 = new Future();
        f1.reject(new RuntimeException("boom"));
        assertTrue(f1.isDone());
        assertThrows(Exception.class, () -> f1.getFuture().get(1, TimeUnit.SECONDS));

        Future f2 = new Future();
        f2.reject("error message");
        assertTrue(f2.isDone());
        var err = assertThrows(CompletionException.class, () -> f2.getFuture().join());
        assertTrue(err.getCause().getMessage().contains("error message"));
    }

    @Test @Timeout(5) void testRaceResolveAndReject() throws Exception {
        Future f1 = new Future(), f2 = new Future(), f3 = new Future();
        Future winner = Future.race(f1, f2, f3);
        assertFalse(winner.isDone());
        f2.resolve("second wins");
        assertEquals("second wins", winner.getFuture().get(1, TimeUnit.SECONDS));

        Future r1 = new Future(), r2 = new Future();
        Future loser = Future.race(r1, r2);
        r1.reject("f1 failed");
        var err = assertThrows(CompletionException.class, () -> loser.getFuture().join());
        assertTrue(err.getCause().getMessage().contains("f1 failed"));
    }

    @Test @Timeout(5) void testAsyncResolve() throws Exception {
        Future f = new Future();
        Thread.ofVirtual().start(() -> {
            try { Thread.sleep(50); } catch (InterruptedException ignored) {}
            f.resolve(42);
        });
        assertEquals(42, f.getFuture().get(2, TimeUnit.SECONDS));
    }
}
