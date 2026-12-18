
namespace ccxt;

using System.Runtime.CompilerServices;

public partial class BaseExchange
{

    public class Future
    {
        public TaskCompletionSource<object> tcs = null;

        public Task<object> task = null;
        public Future()
        {
            // A watch continuation must not block the thread dispatching messages.
            this.tcs = new TaskCompletionSource<object>(TaskCreationOptions.RunContinuationsAsynchronously);
            this.task = this.tcs.Task;
        }

        public void resolve(object data = null)
        {
            // Only the first resolve or reject wins.
            this.tcs.TrySetResult(data);
        }

        public void reject(object data)
        {
            // var callSite = new System.Diagnostics.StackTrace(1, true).GetFrame(0);
            // var msg = (callSite?.GetFileName() ?? "Unknown" ) + " " + (callSite?.GetFileLineNumber() ?? 0) + " " + (callSite?.GetMethod()?.Name ?? "Unknown");
            // System.Diagnostics.Debug.WriteLine($"Future.reject called with: {data} (Type: {data?.GetType().Name ?? "null"})" + " ::: " + msg);
            
            Exception exception;
            
            if (data is Exception ex)
            {
                exception = ex;
            }
            else if (data == null)
            {
                exception = new Exception("Future rejected with null data");
            }
            else
            {
                exception = new Exception($"Future rejected: {data?.ToString() ?? "null"} (Type: {data?.GetType().Name ?? "null"})\n");
            }
            // Teardown can race a message-handler resolve.
            this.tcs.TrySetException(exception);
        }

        public TaskAwaiter<object> GetAwaiter()
        {
            return tcs.Task.GetAwaiter();
        }

        public static Future race(params Future[] futures)
        {
            var future = new Future();
            foreach (var f in futures)
            {
                f.task.ContinueWith((task) =>
                {
                    if (task.IsFaulted)
                    {
                        future.reject(task.Exception);
                    }
                    else if (task.IsCompleted)
                    {
                        future.resolve(task.Result);
                    }
                    else
                    {
                        future.reject(task.Exception);
                    }
                });
            }
            return future;
        }
    }
}