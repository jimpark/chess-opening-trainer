use std::env;
use std::path::Path;

fn main() {
    // Windows keeps Stockfish as a sidecar program: its network embedding does not
    // work with MSVC.
    if env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        build_stockfish();
    }
    tauri_build::build()
}

/// Stockfish source files from its Makefile's SRCS, without main.cpp (see engine/bridge.cpp).
const STOCKFISH_SOURCES: &[&str] = &[
    "attacks.cpp",
    "benchmark.cpp",
    "bitboard.cpp",
    "evaluate.cpp",
    "misc.cpp",
    "movegen.cpp",
    "movepick.cpp",
    "position.cpp",
    "search.cpp",
    "thread.cpp",
    "timeman.cpp",
    "tt.cpp",
    "uci.cpp",
    "ucioption.cpp",
    "tune.cpp",
    "syzygy/tbprobe.cpp",
    "nnue/nnue_accumulator.cpp",
    "nnue/nnue_misc.cpp",
    "nnue/network.cpp",
    "nnue/features/half_ka_v2_hm.cpp",
    "nnue/features/full_threats.cpp",
    "nnue/features/pp_3wide.cpp",
    "engine.cpp",
    "score.cpp",
    "memory.cpp",
];

/// Compiles Stockfish and engine/bridge.cpp into a static library linked into the app.
/// The network is embedded with incbin, so the library holds everything the engine needs.
fn build_stockfish() {
    let src = Path::new("stockfish/src");
    println!("cargo:rerun-if-changed=engine/bridge.cpp");
    println!("cargo:rerun-if-changed=stockfish/src");
    if !src.join("uci.cpp").exists() {
        panic!(
            "Stockfish source is missing from src-tauri/stockfish. Run `just install` or `npm run fetch-stockfish`."
        );
    }

    let arch = env::var("CARGO_CFG_TARGET_ARCH").unwrap();
    let os = env::var("CARGO_CFG_TARGET_OS").unwrap();

    let mut build = cc::Build::new();
    build
        .cpp(true)
        .std("c++17")
        // Optimized even in debug builds: an unoptimized engine searches far less deeply.
        .opt_level(3)
        .debug(false)
        .warnings(false)
        .include(src)
        .file("engine/bridge.cpp")
        .files(STOCKFISH_SOURCES.iter().map(|f| src.join(f)))
        .flag("-fno-exceptions")
        .flag("-funroll-loops")
        .define("NDEBUG", None)
        .define("IS_64BIT", None)
        .define("USE_POPCNT", None);

    // The ARCH settings in Stockfish's Makefile.
    match arch.as_str() {
        "aarch64" => {
            build.define("USE_NEON", "8");
            // apple-silicon: every Apple Silicon Mac has the dot product instructions.
            // armv8: iPhones before the A13 do not.
            if os == "macos" {
                build
                    .define("USE_NEON_DOTPROD", None)
                    .flag("-march=armv8.2-a+dotprod");
                build.define("ARCH", "apple-silicon");
            } else {
                build.define("ARCH", "armv8");
            }
        }
        "x86_64" => {
            // x86-64-sse41-popcnt
            build
                .flag("-msse4.1")
                .flag("-mpopcnt")
                .define("USE_SSE2", None)
                .define("USE_SSSE3", None)
                .define("USE_SSE41", None)
                .define("ARCH", "x86-64-sse41-popcnt");
        }
        other => panic!("No Stockfish build settings for {other}"),
    }

    build.compile("stockfish");
}
