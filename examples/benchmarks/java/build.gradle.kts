plugins {
    application
    java
}

// run.mjs keeps one build directory per measured checkout
System.getenv("BENCH_JAVA_BUILD_DIR")?.let { layout.buildDirectory.set(file(it)) }

repositories {
    mavenCentral()
}

application {
    mainClass.set("bench.Main")
}

dependencies {
    // resolved from the composite build declared in settings.gradle.kts
    implementation("io.github.ccxt:lib")
    // silence Netty/SLF4J stderr noise for a runnable app
    runtimeOnly("org.slf4j:slf4j-nop:2.0.13")
}
