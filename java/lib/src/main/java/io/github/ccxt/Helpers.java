package io.github.ccxt;

public class Helpers {

    // spawn tasks: the arguments are passed by value, so the call site captures no local
    public interface Task1<A> { void run(A a); }
    public interface Task2<A, B> { void run(A a, B b); }
    public interface Task3<A, B, C> { void run(A a, B b, C c); }
    public interface Task4<A, B, C, D> { void run(A a, B b, C c, D d); }
    public interface Task5<A, B, C, D, E> { void run(A a, B b, C c, D d, E e); }
    public interface Task6<A, B, C, D, E, F> { void run(A a, B b, C c, D d, E e, F f); }

    // spawnWithResult calls: same by-value binding, and the call's value is kept
    public interface Call1<A> { Object call(A a) throws Exception; }
    public interface Call2<A, B> { Object call(A a, B b) throws Exception; }
    public interface Call3<A, B, C> { Object call(A a, B b, C c) throws Exception; }
    public interface Call4<A, B, C, D> { Object call(A a, B b, C c, D d) throws Exception; }
}
