import asyncio


def _swallow(f):
    # the loser futures of a settled race linger in client.futures and may be
    # rejected later (unsubscribe / close) with no awaiter - retrieving the
    # exception here marks it consumed so asyncio does not log a
    # "Future exception was never retrieved" warning
    if not f.cancelled():
        f.exception()


# Test by running:
# - python python/ccxt/pro/test/base/test_close.py
# - python python/ccxt/pro/test/base/test_future.py
class Future(asyncio.Future):

    def resolve(self, result=None):
        if not self.done():
            self.set_result(result)

    def reject(self, error=None):
        if not self.done():
            self.set_exception(error)

    @classmethod
    def race(cls, futures):
        """
        Return a Future that resolves/rejects with the first completed input future.

        IMPORTANT:
        - No asyncio.create_task(asyncio.wait(...)) => avoids massive Task churn.
        - We attach done callbacks and detach them immediately once a winner is chosen.
        """

        out = cls()

        if not futures:
            out.set_exception(Exception("Future.race() called with empty futures"))
            return out

        callbacks = {}  # future -> callback

        def detach_all():
            for f, cb in list(callbacks.items()):
                try:
                    f.remove_done_callback(cb)
                except Exception:
                    pass
                # losers may already be done when a broadcast reject settles all
                # raced futures at once, swallow those immediately, still-pending
                # losers get the swallow for their eventual rejection, otherwise
                # every broadcast reject leaves unretrieved exceptions that asyncio
                # dumps at gc as "Future exception was never retrieved" walls
                if f.done():
                    _swallow(f)
                else:
                    # one shared _swallow per future, re-racing a cached pending future must not stack callbacks
                    f.remove_done_callback(_swallow)
                    f.add_done_callback(_swallow)
            callbacks.clear()

        def settle_from(f):
            if out.done():
                detach_all()
                return
            try:
                if f.cancelled():
                    out.cancel()
                    return
                err = f.exception()
                if err is not None:
                    out.set_exception(err)
                else:
                    out.set_result(f.result())
            finally:
                detach_all()

        # Fast path: if any future is already done, settle immediately.
        for f in futures:
            if f.done():
                settle_from(f)
                return out

        # Attach callbacks to settle on first completion.
        for f in futures:
            def _cb(ff, _settle=settle_from):
                _settle(ff)
            callbacks[f] = _cb
            f.add_done_callback(_cb)

        # If the returned future is cancelled externally, detach callbacks.
        def _out_done(_):
            detach_all()
        out.add_done_callback(_out_done)

        return out


class SharedFuture(Future):

    def __await__(self):
        # Await directly so cancellation affects only the caller's mirror.
        # gather, ensure_future, shield and wait_for (Python <= 3.11) bypass
        # this method when given the shared future instead of a coroutine.
        return Future.race([self]).__await__()
