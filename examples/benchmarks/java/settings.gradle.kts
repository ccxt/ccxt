// Standalone build so the benchmark lives under examples/ without being a module
// of the java/ project. A composite build pulls in the library from ../../../java, or from
// another ccxt checkout: BENCH_CHECKOUT=/path/to/ccxt.
rootProject.name = "ccxt-benchmark"

includeBuild(System.getenv("BENCH_CHECKOUT")?.let { "$it/java" } ?: "../../../java")
